/**
 * What the player says on a quest page, and what the NPC answers. PURE.
 *
 * Measured on the cached quest pages (2026-12-02): 3,996 lines hold `You say` on 783 pages. The
 * shape is the game's own chat line, pasted, with the NPC's line under it:
 *
 *   You say, 'What job?'
 *
 *   : Basher Nanrum says 'Me in charge of making torches ... getted Nanrum three fire beetle eyes ...'
 *
 * 3,582 of the lines are exactly `You say, '...'`; the rest carry decoration this reader takes
 * off: a leading `:`, `;` or `*`, bold or italic quotes, `<i>`, a `<span>`, double quotes, a
 * missing comma, a trailing full stop or `<br>`. The line under it names the speaker before
 * `says`; an emote (`Telin Darkforest scratches the coin ...`) gives no reply. Read: 3,813 say
 * lines on 773 quests, 3,459 with a reply, 3,499 with a speaker the header or a mob page names.
 *
 * `[keywords]` are the bracketed words of the NPC's own lines, kept apart from the say lines: a
 * keyword is what the NPC reacts to, not always what starts the quest.
 *
 * A say line that comes after a hand-in (owner, 2026-12-08, the Shaman Epic's Bondl Felligan: he took the Tiny Gem,
 * walked out of the sewers and asked "Are you gonna let me buy some booze with this or not?"; the answer is "You can buy
 * booze." and any other ends the quest line: "did we not scrape something, he disappeared on me?") carries the
 * hand-in line between it and the say line before it (`gave`: `Give Bondl the "Tiny Gem".`) and the short bold
 * instruction lines after that hand-in (`lead`: `Next, wait for him to move and follow him out of the sewers ...`). A
 * section heading between them ends the hand-in's reach. The app shows such lines on the hand-in step
 * (src/shared/quests/questSayChain.ts `questStepAfterGives`).
 */
import type { QuestSayLine } from '../../src/shared/quests/types'
import { stripMarkup, titleKey } from './questPage'
import { questGiveTo } from '../../src/shared/quests/questPageWarns'
import { questIsWait } from '../../src/shared/quests/questWaitTime'

/** The longest reply kept; the page has the rest. */
export const MAX_REPLY = 140
/** A second sentence is kept while the two together stay within this. */
const TWO_SENTENCES = 100
/** The most say lines kept for one page (the longest pages paste whole conversations for a dozen quests). */
export const MAX_SAY_LINES = 60

const DECOR_RE = /^[\s:;*#]+/
const SAY_RE = /^you say\b[,:]?\s*(.*)$/i
const SPEAKER_RE = /^(.{2,60}?)\s+(?:says?|shouts?|replies|responds|exclaims|whispers)\b,?\s*(?:to you,?\s*)?['"](.*)$/i
const KEYWORD_RE = /(?<!\[)\[([^[\]]{2,60})\](?!\])/g
/** A walkthrough line that hands an item over: `Give Bondl the "[[Tiny Gem]]".`, `Turn in the pelt to ...`. */
const GIVE_RE = /\b(?:give|gave|hand|hands|handed|turn(?:ed)? in|turn it in|return(?!\s+to\b))\b/i
const HEADING_RE = /^\s*={2,}.*={2,}\s*$/
/** A walkthrough instruction line: the whole line in bold. */
const BOLD_RE = /^\s*[:*]*\s*'''(.+?)'''\s*$/
/** The longest bold line kept as a lead-in, and the most of them: a longer note stays on the page. */
export const MAX_LEAD = 160
const MAX_LEADS = 2
/** The longest hand-in line read as one: a longer line is a paragraph of the story. */
const MAX_GAVE = 200

/** A line with its indent, tags and bold or italic marks off. */
function bare(line: string): string {
  return line
    .replace(/<[^>]+>/g, '')
    .replace(DECOR_RE, '')
    .replace(/'{2,}/g, '')
    .trim()
}

/** The words between a chat line's quotes; a line with no closing quote runs to its end. */
function quoted(text: string): string {
  const t = text.trim()
  const open = t[0]
  if (open !== "'" && open !== '"') return t
  // The first closing quote ends it: what follows is the editor's note (`'I willin ta test.' (Note:
  // The phrase "I'm willing ..." also works)`) or a second saying. A single quote with a letter
  // after it is an apostrophe inside the words (`Teir'Dal`), not the end; nor is a plural's (`singleClose`).
  const close = open === '"' ? t.indexOf(open, 1) : singleClose(t)
  return (close > 0 ? t.slice(1, close) : t.slice(1)).trim()
}

/**
 * Where a single-quoted saying ends: the first quote with no letter after it, except a plural's apostrophe (an `s`
 * before it, a lower-case word after it, another quote later: `'I have contributed to the Scouts' cause'`).
 */
function singleClose(t: string): number {
  for (let k = 1; k < t.length; k++) {
    if (t[k] !== "'" || /[A-Za-z]/.test(t[k + 1] ?? '')) continue
    const plural = /s/i.test(t[k - 1]) && /^\s+[a-z]/.test(t.slice(k + 1)) && t.indexOf("'", k + 1) > 0
    if (!plural) return k
  }
  return -1
}

function sayOf(line: string): string | undefined {
  const m = SAY_RE.exec(bare(line))
  if (!m) return undefined
  const said = stripMarkup(quoted(m[1])).trim()
  return said.length > 0 && said.length <= 160 ? said : undefined
}

interface Spoken {
  npc: string
  text: string
}

/** An NPC's chat line: who speaks and what, quotes off. */
function spokenOf(line: string): Spoken | undefined {
  const m = SPEAKER_RE.exec(bare(stripMarkup(line.replace(/'{2,}/g, ''))))
  if (!m || /^you$/i.test(m[1])) return undefined
  const text = m[2].replace(/['"]\s*$/, '').trim()
  return text ? { npc: m[1].trim(), text } : undefined
}

/** The first sentence of a reply, and the second when the two stay short; cut at MAX_REPLY. */
export function shortReply(text: string): string {
  const sentences = text.split(/(?<=[.!?])\s+/)
  let out = sentences[0]
  if (sentences.length > 1 && out.length + sentences[1].length + 1 <= TWO_SENTENCES) out += ' ' + sentences[1]
  return out.length <= MAX_REPLY ? out : out.slice(0, MAX_REPLY - 1).trimEnd() + '…'
}

export interface SayResult {
  sayLines: QuestSayLine[]
  keywords: string[]
}

/** The NPC a greeting names: `Hail, Basher Nanrum` -> the known NPC of that name. */
function hailed(say: string, known: ReadonlyMap<string, string>): string | undefined {
  const m = /^hail,?\s+(.+?)[.!]?$/i.exec(say)
  return m ? known.get(titleKey(m[1])) : undefined
}

/** The reply under a say line: the next line that is not blank, when an NPC speaks it. */
function replyAfter(lines: readonly string[], at: number): Spoken | undefined {
  let j = at + 1
  while (j < lines.length && bare(lines[j]) === '') j++
  return j < lines.length ? spokenOf(lines[j]) : undefined
}

function keywordsOf(lines: readonly string[]): string[] {
  const seen = new Map<string, string>()
  for (const line of lines) {
    const spoken = spokenOf(line)
    if (!spoken) continue
    for (const m of line.replace(/\[\[[^\]]*\]\]/g, ' ').matchAll(KEYWORD_RE)) {
      const word = stripMarkup(m[1]).trim()
      if (word && !/^(?:sic|\d+)$/i.test(word) && !seen.has(word.toLowerCase())) seen.set(word.toLowerCase(), word)
    }
  }
  return [...seen.values()]
}

/** A warning with what places it (`QuestSayLine.near`): its own paragraph when that says "give the X to NPC", else the
 *  hand-in line it follows (or, after a heading, the one it comes before), else its own paragraph (`para`). */
interface Warn {
  w: string
  near: string
  para: string
}

/** A warning's `near`, its paragraph when nothing else places it. */
const placed = (x: Warn): Warn => (x.near === '' ? { ...x, near: x.para } : x)

interface AfterGive {
  gave?: string
  lead?: string[]
  /** with `gave`: the first plain-prose instruction after the hand-in, its first sentences (MAX_GO_SENTENCES) */
  go?: string
  /** warnings that belong to this say line's step (after the hand-in, or after a heading with no hand-in) */
  warn?: Warn[]
  /** warnings after a heading and before a hand-in line: that hand-in's own */
  giveWarn?: Warn[]
  /** warnings before any heading or hand-in: the step of the say line before */
  prevWarn?: Warn[]
}

/** A walkthrough instruction's first word: `Follow Ooglyn.`, `Go to the location`, `Wait for him`. */
const GO_RE = /^(?:follow|go|head|run|swim|travel|wait|stay|return|walk|move|sit|camp)\b/i
/** A location the walkthrough gives: `location -1600, +4200`, `loc 30, 480`. */
const LOC_RE = /\b(?:loc(?:ation)?|at)\s*\(?\s*[+-]?\d+(?:\.\d+)?\s*,\s*[+-]?\d+/i
/** A warning sentence, bold or not: `WARNING:`, `NOTE:`, `DO NOT`, `Do NOT`, `DON'T` (as written, upper case). */
const WARN_RE = /\bWARNING\b|\bNOTE\s*:|\bDO NOT\b|\bDo NOT\b|\bDON'T\b|\bDon'T\b/
const MARKER_RE = /^\s*(?:WARNING|NOTE)\s*:/
/**
 * A walkthrough line that sends the player to kill or loot: `Loot a Symbol of Insanity from a tortured soul.`,
 * `Then kill a tortured soul`. It ends a hand-in's reach (Necromancer Epic: the golem fight and the loot sit between "Hand
 * him the Symbol of Testing" and "What do I do with the symbol of insanity?", which asks about the loot, not the hand-in).
 */
const KILL_LOOT_RE = /^(?:then|now|next|finally)?,?\s*(?:kill|loot)\b/i
/** The most sentences of an instruction kept, and its longest; the page has the rest. */
const MAX_GO_SENTENCES = 3
const MAX_GO = 320
/** The longest warning kept (a marker's sentence and the next). Every warning is kept: none is dropped for count. */
export const MAX_WARN = 240

/** A line of the walkthrough's own prose: not an NPC's words, not game text (an indented line), not a table or tag. */
function proseOf(line: string): string | undefined {
  if (/^[ \t]/.test(line) || /^\s*[|{!<]/.test(line) || spokenOf(line) !== undefined) return undefined
  if (/^\s*Your faction standing\b/i.test(line)) return undefined
  const text = stripMarkup(bare(line)).replace(/\s+/g, ' ').trim()
  return text === '' ? undefined : text
}

const sentencesOf = (text: string): string[] => text.split(/(?<=[.!?])\s+(?=[A-Z"'(])/).filter((x) => x.trim() !== '')

const cut = (text: string, max: number): string => (text.length <= max ? text : text.slice(0, max - 1).trimEnd() + '…')

/**
 * A prose line's warning sentences (owner, 2026-12-08, Shaman Epic: he followed Ooglyn back to shore and left the wait spot,
 * "again our steps are lacking important information and warnings"): a `WARNING:` or `NOTE:` sentence with the one
 * after it; a `DO NOT` sentence, with the one before it when it is only the words (`... and then swim away. DO NOT.`).
 */
export function warningsOf(text: string): string[] {
  const ss = sentencesOf(text)
  const used = new Set<number>()
  const out: string[] = []
  ss.forEach((sentence, k) => {
    if (used.has(k) || !WARN_RE.test(sentence)) return
    let from = k
    let to = k
    if (MARKER_RE.test(sentence) && k + 1 < ss.length && sentence.length + ss[k + 1].length < MAX_WARN) to = k + 1
    else if (sentence.replace(/[^A-Za-z]/g, '').length < 12 && k > 0 && !used.has(k - 1)) from = k - 1
    for (let x = from; x <= to; x++) used.add(x)
    // an editor's arrows or brackets around it are no part of it (`>>>>NOTE: DO NOT give ...<<<`)
    const words = ss.slice(from, to + 1).join(' ').replace(/^[^A-Za-z]+/, '').replace(/[\s<>)]+$/, '')
    out.push(cut(words, MAX_WARN))
  })
  return out
}

/** A plain-prose instruction paragraph's first sentences, when it starts with an instruction or gives a location. */
function goOf(text: string): string | undefined {
  const ss = sentencesOf(text)
  if (ss.length === 0 || !(GO_RE.test(ss[0]) || LOC_RE.test(ss[0]))) return undefined
  let out = ss[0]
  for (const x of ss.slice(1, MAX_GO_SENTENCES)) {
    if (WARN_RE.test(x) || out.length + x.length + 1 > MAX_GO) break
    out += ' ' + x
  }
  return cut(out, MAX_GO)
}

/** The scan of the walkthrough between two say lines (`afterGive`). */
class AfterScan {
  gave: string | undefined
  gavePre = false
  /** A kill or loot instruction after the hand-in: the say line after it is no follow-up of that hand-in. */
  ended = false
  lead: string[] = []
  go: string | undefined
  heading = false
  readonly warn: Warn[] = []
  readonly pending: Warn[] = []
  readonly prevWarn: Warn[] = []
  readonly giveWarn: Warn[] = []

  /** A heading ends the hand-in's reach: what was said after it was that hand-in's, the nearest step before. */
  onHeading(): void {
    if (this.gave !== undefined) this.prevWarn.push(...this.warn.splice(0))
    this.gave = undefined
    this.go = undefined
    this.heading = true
  }

  onHandIn(line: string, gave: string): void {
    this.gave = gave
    this.ended = false
    this.lead = []
    this.go = undefined
    this.gavePre = /^[ \t]/.test(line)
    // every hand-in after a heading takes the warnings read since (never only the last one's: Shaman Epic, Part 7's
    // "DO NOT give the 3 books to the Spirit Sentinel near CoM" was lost under Part 10's)
    this.giveWarn.push(...this.pending.splice(0).map((x) => (x.near === '' ? { ...x, near: gave } : x)))
  }

  /** A paragraph's warnings, each with what places it (`Warn`). */
  onWarns(warns: readonly string[], para: string): void {
    const near = (questGiveTo(para) === undefined ? this.gave : para) ?? ''
    const ws = warns.map((w) => ({ w, near, para }))
    if (this.gave !== undefined) this.warn.push(...ws)
    else (this.heading ? this.pending : this.prevWarn).push(...ws)
  }

  /** A kill or loot instruction after the hand-in ends its reach (`ended`). */
  endOnKillLoot(prose: string | undefined): void {
    if (this.gave !== undefined && prose !== undefined && KILL_LOOT_RE.test(prose)) this.ended = true
  }

  onLine(line: string): void {
    const prose = proseOf(line)
    const warns = prose === undefined ? [] : warningsOf(prose)
    const gave = warns.length === 0 ? handIn(line) : undefined
    if (gave !== undefined) {
      this.onHandIn(line, gave)
      return
    }
    this.onWarns(warns, prose ?? '')
    if (warns.length === 0) this.endOnKillLoot(prose)
    if (this.gave === undefined || warns.length > 0) return
    const bold = boldOf(line)
    this.lead.push(...bold)
    if (bold.length === 0 && this.go === undefined && !this.gavePre && prose !== undefined) this.go = goOf(prose)
  }

  result(): AfterGive {
    const warn = [...this.pending, ...this.warn]
    const cap = (xs: Warn[]): Warn[] => onceEach(xs.map(placed))
    const out: AfterGive = {
      ...(warn.length === 0 ? {} : { warn: cap(warn) }),
      ...(this.giveWarn.length === 0 ? {} : { giveWarn: cap(this.giveWarn) }),
      ...(this.prevWarn.length === 0 ? {} : { prevWarn: cap(this.prevWarn) })
    }
    if (this.gave === undefined || this.ended) return out
    Object.assign(out, { gave: this.gave }, this.go === undefined ? {} : { go: this.go })
    const lead = this.lead
    if (!(lead.length === 0 || lead.length > MAX_LEADS || lead.some((l) => l.length > MAX_LEAD))) out.lead = lead
    return out
  }
}

/**
 * The hand-in between two say lines (`from` up to `to`, both exclusive): the last line that hands an item over, not an
 * NPC's own words, with no heading after it; and the bold lines after it as the lead-in, when each is short. Also the
 * walkthrough's warnings between the two (`warningsOf`), each with the step it belongs to: the nearest NPC or action
 * before it in page order (a heading starts a new part: what follows it is the next step's), and the first plain-prose
 * instruction after a hand-in (`go`: `Follow Ooglyn. She will swim past a ruined boat ... at location -1600, +4200.`).
 */
function afterGive(lines: readonly string[], from: number, to: number): AfterGive {
  const scan = new AfterScan()
  for (let j = from + 1; j < to; j++) {
    const line = lines[j]
    if (HEADING_RE.test(line)) scan.onHeading()
    else if (!(bare(line) === '' || /^\s*[|{!]/.test(line) || spokenOf(line) !== undefined)) scan.onLine(line)
  }
  return scan.result()
}

/** A hand-in line's words: an instruction line; a longer paragraph that says "give" is the page's story. */
function handIn(line: string): string | undefined {
  const text = stripMarkup(line.replace(/^[\s:;*#]+/, ''))
  return GIVE_RE.test(text) && text.length <= MAX_GAVE ? text : undefined
}

/** A whole-line bold instruction's words, or none. */
function boldOf(line: string): string[] {
  const bold = BOLD_RE.exec(line)?.[1]
  const said = bold === undefined ? '' : stripMarkup(bold)
  return said === '' ? [] : [said]
}

/** Warnings, each once (the first kept). */
function onceEach(xs: readonly Warn[]): Warn[] {
  const seen = new Set<string>()
  return xs.filter((x) => !seen.has(x.w) && Boolean(seen.add(x.w)))
}

/** Each kept say line's warnings with what places them, until `finishWarns` writes them onto the line. */
type WarnsOf = Map<QuestSayLine, { warn: Warn[]; give: Warn[] }>

/** More warnings on a say line, each once. */
function addWarns(all: WarnsOf, line: QuestSayLine | undefined, warn: readonly Warn[] | undefined, give: readonly Warn[] = []): void {
  if (line === undefined || (warn === undefined && give.length === 0)) return
  const had = all.get(line) ?? { warn: [], give: [] }
  all.set(line, { warn: onceEach([...had.warn, ...(warn ?? [])]), give: onceEach([...had.give, ...give]) })
}

/** The say lines' `warn`, `giveWarn` and `near` (what places each, in that order; omitted when nothing does). */
function finishWarns(all: WarnsOf): void {
  for (const [line, { warn, give }] of all) {
    if (warn.length > 0) line.warn = warn.map((x) => x.w)
    if (give.length > 0) line.giveWarn = give.map((x) => x.w)
    const near = [...warn, ...give].map((x) => x.near)
    if (near.some((x) => x !== '')) line.near = near
  }
}

/** A say line with the hand-in before it, when there is one (its warnings go through `addWarns`). */
function withAfter(out: QuestSayLine, after: AfterGive | undefined): QuestSayLine {
  if (after === undefined) return out
  const { prevWarn: _p, warn: _w, giveWarn: _g, ...keep } = after
  return { ...out, ...keep }
}

/**
 * Who a chat line's lead names. The words before `says` are a name (`Basher Nanrum`), or a name and
 * what it does (`Abe the Abandoned shakes his head in amusement and`), or no name at all (`She`): the
 * longest run of leading words that is an NPC of the page's header or a mob page is the speaker.
 */
function speakerOf(lead: string, known: ReadonlyMap<string, string>, isNpc: (name: string) => boolean): string | undefined {
  const words = lead.replace(/[^\w`' -]+/g, ' ').trim().split(/\s+/).slice(0, 6)
  for (let n = words.length; n > 0; n--) {
    const cand = words.slice(0, n).join(' ')
    const header = known.get(titleKey(cand))
    if (header !== undefined) return header
    if (isNpc(cand)) return cand
  }
  return undefined
}

interface SayCtx {
  known: ReadonlyMap<string, string>
  isNpc: (name: string) => boolean
  seen: Set<string>
}

/** Who say line `i` is said to: the NPC who answers it, else the one it greets. */
function answered(lines: readonly string[], i: number, say: string, c: Pick<SayCtx, 'known' | 'isNpc'>): { reply?: Spoken; npc?: string } {
  const reply = replyAfter(lines, i)
  return { reply, npc: (reply ? speakerOf(reply.npc, c.known, c.isNpc) : undefined) ?? hailed(say, c.known) }
}

/**
 * Line `i` as a say line, its words and whom they are said to as `parseSayLines` reads them (`known`: the page's header
 * NPCs by `titleKey`); undefined when it is no say line. The walkthrough's say-then-receive step (audit B7) reads it.
 */
export function sayLineAt(lines: readonly string[], i: number, known: ReadonlyMap<string, string>, isNpc: (name: string) => boolean): { say: string; npc?: string } | undefined {
  const say = sayOf(lines[i])
  return say === undefined ? undefined : { say, npc: answered(lines, i, say, { known, isNpc }).npc }
}

/** The NPC who speaks a chat line, named as `parseSayLines` names a speaker; undefined for any other line or an unknown speaker. */
export function speakerOfLine(line: string, known: ReadonlyMap<string, string>, isNpc: (name: string) => boolean): string | undefined {
  const spoken = spokenOf(line)
  return spoken === undefined ? undefined : speakerOf(spoken.npc, known, isNpc)
}

/** Say line `i` with its NPC and reply, or none when the same words were kept already (`seen`). */
function newSayLine(lines: readonly string[], i: number, say: string, c: SayCtx): QuestSayLine | undefined {
  const { reply, npc } = answered(lines, i, say, c)
  // The same words again are a new line only when another NPC answers them.
  const key = `${npc ?? ''}\n${say}`.toLowerCase()
  const plain = `\n${say}`.toLowerCase()
  if (c.seen.has(key) || (reply === undefined && c.seen.has(plain))) return undefined
  c.seen.add(key).add(plain)
  const out: QuestSayLine = npc === undefined ? { say } : { npc, say }
  if (reply) out.reply = shortReply(reply.text)
  return out
}

type Timing = Pick<QuestSayLine, 'wait' | 'left' | 'greet'>

/** Two stretches' timed waits, in page order; the later greeting. */
function mergeTiming(a: Timing, b: Timing): Timing {
  const wait = [...(a.wait ?? []), ...(b.wait ?? [])]
  const left = [...(a.left ?? []), ...(b.left ?? [])]
  const greet = b.greet ?? a.greet
  return { ...(wait.length === 0 ? {} : { wait }), ...(left.length === 0 ? {} : { left }), ...(greet === undefined ? {} : { greet }) }
}

/** A repeat "Hail X" not kept: whom it greets, so the lines after it are X's (questSayChain.ts `lineKeys`). */
function greetOf(say: string): Timing {
  const who = /^hail,?\s+(.+?)[.!]?$/i.exec(say.trim())?.[1]
  return who === undefined ? {} : { greet: who }
}

/** An NPC asking you along as it leaves: `Come with me, shaman`, `Follow me Shaman!`, `Why don't ye come with me`. */
const LURE_RE = /\b(?:come with me|follow me)\b/i
/** A wait sentence about an NPC leaving: `3 minutes after Srafen speaks, he will say this and depart:`. */
const LEAVE_RE = /\b(?:depart|departs|leave|leaves|despawns?)\b/i

/**
 * The walkthrough's timed waits between two say lines (owner, 2026-12-08, Shaman Epic's Test of Patience: "a sort of step
 * for each interaction"): each sentence that times a wait (questWaitTime.ts `questIsWait`), as the say line's `wait`
 * (`Three minutes after Srafen appears, Dillon the Drowned will appear.`), or, when it says an NPC leaves and that NPC's
 * words then ask you along, as its `left` (`3 minutes after Srafen speaks, he will say this and depart.`).
 */
function timingOf(lines: readonly string[], from: number, to: number): Timing {
  const wait: string[] = []
  const left: string[] = []
  let leaving: string | undefined
  for (let j = from + 1; j < to; j++) {
    const line = lines[j]
    if (HEADING_RE.test(line) || bare(line) === '') continue
    const prose = spokenOf(line) === undefined ? proseOf(line) : undefined
    if (prose === undefined) {
      if (leaving !== undefined && LURE_RE.test(stripMarkup(bare(line)))) [left[left.length], leaving] = [leaving, undefined]
      continue
    }
    for (const sentence of prose.split(/(?<=[.!?])\s+(?=[A-Z0-9"'(])/).filter(questIsWait)) {
      if (LEAVE_RE.test(sentence)) leaving = sentence.replace(/[\s:]+$/, '.')
      else wait.push(sentence)
    }
  }
  return { ...(wait.length === 0 ? {} : { wait }), ...(left.length === 0 ? {} : { left }) }
}

/**
 * The page's say lines, in page order, each once. `npcs` are the names the page's header gives
 * (giver, related NPCs) and `isNpc` knows the mob pages: a speaker or a greeted name is kept only
 * when it is one of them, written the header's way.
 */
export function parseSayLines(wikitext: string, npcs: readonly string[], isNpc: (name: string) => boolean = () => false): SayResult {
  const known = new Map(npcs.map((n) => [titleKey(n), n]))
  const lines = wikitext.replace(/\r\n/g, '\n').split('\n')
  const sayLines: QuestSayLine[] = []
  const warns: WarnsOf = new Map()
  const seen = new Set<string>()
  let prev = -1
  let carry: Timing = {}
  lines.forEach((line, i) => {
    const say = sayOf(line)
    if (say === undefined) return
    // the first say line has the page's header before it, no hand-in of the walkthrough
    const after = prev < 0 ? undefined : afterGive(lines, prev, i)
    // a repeat line not kept hands its timed waits and its greeting to the next line kept
    const timing = mergeTiming(carry, prev < 0 ? {} : timingOf(lines, prev, i))
    prev = i
    // the warnings before any heading or hand-in are the step of the line before's (the last one kept)
    addWarns(warns, sayLines.at(-1), after?.prevWarn)
    const out = sayLines.length >= MAX_SAY_LINES ? undefined : newSayLine(lines, i, say, { known, isNpc, seen })
    if (out !== undefined) sayLines.push({ ...withAfter(out, after), ...timing })
    carry = out === undefined ? { ...timing, ...greetOf(say) } : {}
    // a line not kept (the cap, the same words again) leaves its warnings on the line before: never dropped
    addWarns(warns, sayLines.at(-1), after?.warn, after?.giveWarn)
  })
  finishWarns(warns)
  return { sayLines, keywords: keywordsOf(lines) }
}
