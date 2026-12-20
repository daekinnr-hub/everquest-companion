// shared/quests/questTalk.ts — A TALK TICKS ITSELF FROM WHAT THE NPC SAID BACK (owner, 2026-12-06, asked whether quest
// talk steps should tick from the NPC's reply line: "Yes"; Malkil's report: for Broom of Trilon his log has `Vira says,
// 'I will construct a replica of the broom of Trilon for you'`, and for Shovel of Ponz `... 'I will create a replica of
// the shovel of Ponz for you'`). The evidence is the engine's `npcTalk` rows (shared/npcTalk.ts): each NPC line that
// answered the player's own say within 3 s. Pure.
//
// THE RULE, measured on the owner's log and archives and Malkil's (BRANCH_NOTES "Quests tab", MEASURED "NPC replies"):
//   * THE NPC: the row's NPC is the talk's (questNpcFold; a page's "Merchant Tyslin (North Felwithe)" drops its "(...)").
//   * THE PAGE'S QUOTE DECIDES when the page quotes the NPC's reply to these words (a say line with the same NPC and
//     words, MIN_QUOTE words at least): the NPC said a line holding the quote, or starting like it, the words in order,
//     QUOTE_SHARE of them, a word the page misspells counting (`sameWord`: "secrets" for the game's "secets"; the
//     page's "Soandso" / "______" for the player's name is no word).
//     A keyword answered by anything else is not the talk: in the two logs those answers were refusals (Priestess
//     Ghalea's "The Clerics of Underfoot have yet to see your faith", Diggins' "I can't quite trust you").
//   * NO QUOTE: the player said the words (every word of one of its keywords, the question words aside: "gnoll bounty"
//     does "What gnoll bounty?") and the NPC answered. The engine never files a faction's stock reply.
//   * NO WORDS: a talk that starts sub-quests (`starts`, questSubQuest.ts: "Get the Shovel of Ponz and Broom of Trilon
//     quests from Vira") is heard when each sub-quest's own start talk is (its page's last say line to that NPC quoting a
//     reply: "I will construct a replica of the broom of Trilon ..."). Any other talk with no words is heard when the NPC
//     named what the talk gives outside [brackets] (a [keyword] in a menu offers a topic, it gives nothing).
//   * A HAIL STEP (owner, 2026-12-08, "MORE CONFUSION": Warrior Epic Quest's "Hail Kargek Redblade and Wenden
//     Blackhammer in East Freeport" said "Not tracked from the log" though his log has `You say, 'Hail, Kargek
//     Redblade'` and `You say, 'Hail, Wenden Blackhammer'`): a talk with no words, no item and no sub-quest whose line
//     only says to hail or talk to NPCs ("Hail X", "Talk to X", "Speak with X", "Greet X", "Meet X"; never one that
//     says to ask, say, tell or agree to something the page gives no words for) names its NPCs (`questHailNpcs`: the
//     step's own and every other NPC of the quest the line names before its place or its "who"). Each is heard when the
//     engine's `hails` row shows the player hailed it, or an `npcTalk` row shows it answering the player, in the step's
//     zone when both are known (`zonesAgree`: "Freeport" holds "East Freeport"). The step is done once every NPC is; one
//     of two reads "1 of 2 hailed". A hail the NPC answers in an emote (`Kargek Redblade looks up from his forge and
//     says, ...`) is no `npcTalk` row, so the hail itself is the proof; a say of "Hail, X" counts it too.
//   * After the quest's last Start over; the newest such line is the evidence.
// A Start card say line (QuestStartCard.tsx) is the same talk: its NPC, its words, its own quote.

import { damerauLevenshtein } from '../fuzzy'
import type { HailRow } from '../hails'
import type { NpcTalkRow } from '../npcTalk'
import { zoneIdentity } from './questHere'
import type { QuestGraphNode, QuestNodeEvidence } from './questGraphTypes'
import { questNpcFold } from './questSpawn'
import type { QuestSayLine } from './types'

/** A quote shorter than this says too little to decide (`Welcome.`): the words decide. */
const MIN_QUOTE = 2
/** A quote this long may sit anywhere in the line (an NPC's second sentence); a shorter one opens it. */
const LONG_QUOTE = 5
/** The share of the quote's words the line's head must hold, in order: the same NPC says long shared openings ("I will
 *  construct a replica of the broom of Trilon for you, but I will need ..." and "I will create a replica of the shovel
 *  of Ponz ..." share 22 of 27 words). */
const QUOTE_SHARE = 0.9
/** Words a say wraps its keyword in: "What of the Broom of Trilon?" is the keyword "broom of trilon". */
const FILLER = new Set('what of the a an about is are who where why how i im am me my to in on for tell please do does did can will would you your like'.split(' '))

/** Lower-cased words, quotes dropped (`haven't` → `havent`), every other mark a break. */
export function questTalkWords(s: string): string[] {
  const t = s
    .toLowerCase()
    .replace(/[`’´‘']/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
  return t === '' ? [] : t.split(' ')
}

/** How a page writes the player in a quote ("Oh thank you Soandso.", "Hello [name]."; underscores are no word). */
const PLAYER_MARK = /\bSoandso\b|\[(?:player|name)\]|\(character ?name\)|<name>/gi

/** A page's quote as words: the player's mark out, and where the page cut it off ("…") its last word, maybe cut too. */
function quoteWords(reply: string | undefined): string[] {
  if (reply === undefined) return []
  const words = questTalkWords(reply.replace(PLAYER_MARK, ' ').replace(/…\s*$/, ''))
  return /…\s*$/.test(reply) ? words.slice(0, -1) : words
}

/** The same word, or the page's spelling of it ("secrets" for the game's "secets", "withn", "Fairie", "Lucky" for
 *  "Luckily"): one edit (fuzzy.ts, a swapped pair is one) in a word of 4 letters or more, two in one of 6 or more; a
 *  shorter word only as itself ("the" is never "she"). "broom" is never "shovel". */
function sameWord(a: string, b: string): boolean {
  if (a === b) return true
  const long = Math.max(a.length, b.length)
  if (long < 4) return false
  const cap = long >= 6 ? 2 : 1
  return damerauLevenshtein(a, b, cap) <= cap
}

/** How many of `a`'s words `b` holds in order (longest common subsequence, `sameWord`). */
function inOrder(a: readonly string[], b: readonly string[]): number {
  const row = new Array<number>(b.length + 1).fill(0)
  for (const x of a) {
    let diag = 0
    for (let j = 1; j <= b.length; j++) {
      const up = row[j] ?? 0
      row[j] = sameWord(x, b[j - 1] ?? '') ? diag + 1 : Math.max(up, row[j - 1] ?? 0)
      diag = up
    }
  }
  return row[b.length] ?? 0
}

/** The NPC's line is the one the page quotes. */
export function questReplyMatches(quote: string, text: string): boolean {
  const q = quoteWords(quote)
  if (q.length < MIN_QUOTE) return false
  const t = questTalkWords(text)
  if (q.length >= LONG_QUOTE && ` ${t.join(' ')} `.includes(` ${q.join(' ')} `)) return true
  const head = t.slice(0, q.length + Math.ceil(q.length / 4) + 2)
  return inOrder(q, head) >= QUOTE_SHARE * q.length
}

/** The player's say holds one of the talk's keywords. A list ("not, haven't seen, feed") is one keyword each; a hail is one;
 *  a `; ` list (the review reader's "Hail, a lesser spirit; Yes; ...", questSay.ts `questSayPhrases`) is one line each. */
export function questSaidMatches(say: string, said: string): boolean {
  const got = new Set(questTalkWords(said))
  const keys = say.split(';').flatMap((line) => (/^\s*hail\b/i.test(line) ? [line] : line.split(/,|"|\band\b|\bthen\b/i)))
  return keys.some((k) => {
    const all = questTalkWords(k)
    const words = all.filter((w) => !FILLER.has(w))
    const need = words.length > 0 ? words : all
    return need.length > 0 && need.every((w) => got.has(w))
  })
}

/** The NPC key a talk and a row are matched by. */
export const questTalkNpcKey = (name: string): string => questNpcFold(name.replace(/\s*\([^)]*\)\s*$/, ''))

const BY_NPC = new WeakMap<readonly NpcTalkRow[], Map<string, NpcTalkRow[]>>()

/** The rows of one NPC, oldest first; the snapshot is split by NPC once. */
function rowsOf(rows: readonly NpcTalkRow[], npc: string): readonly NpcTalkRow[] {
  let byNpc = BY_NPC.get(rows)
  if (byNpc === undefined) {
    byNpc = new Map()
    for (const r of rows) {
      const k = questTalkNpcKey(r.npc)
      const list = byNpc.get(k)
      if (list === undefined) byNpc.set(k, [r])
      else list.push(r)
    }
    BY_NPC.set(rows, byNpc)
  }
  return byNpc.get(questTalkNpcKey(npc)) ?? []
}

const HAILS_BY_NPC = new WeakMap<readonly HailRow[], Map<string, HailRow>>()

/** The player's newest hail of `npc` (one row per NPC); the snapshot is keyed once. */
function hailOf(rows: readonly HailRow[] | undefined, npc: string): HailRow | undefined {
  if (rows === undefined || rows.length === 0) return undefined
  let byNpc = HAILS_BY_NPC.get(rows)
  if (byNpc === undefined) {
    byNpc = new Map()
    for (const r of rows) {
      const k = questTalkNpcKey(r.name)
      const had = byNpc.get(k)
      if (had === undefined || r.ts >= had.ts) byNpc.set(k, r)
    }
    HAILS_BY_NPC.set(rows, byNpc)
  }
  return byNpc.get(questTalkNpcKey(npc))
}

/** A hail as a talk row: the player's say, no answer. */
const hailRow = (h: HailRow): NpcTalkRow => ({ key: h.key, npc: h.name, said: `Hail, ${h.name}`, text: '', ts: h.ts, ...(h.zone === undefined ? {} : { zone: h.zone }) })

/** The step's zone and the zone the log stated agree: either unknown, one zone by the zone table, or one's words
 *  inside the other's (the page's "Freeport" is the log's "East Freeport"). */
export function zonesAgree(step: string | readonly string[] | undefined, log: string | undefined): boolean {
  if (typeof step === 'object') return step.length === 0 || step.some((z) => zonesAgree(z, log))
  const a = zoneIdentity(step)
  const b = zoneIdentity(log)
  if (a === '' || b === '' || a === b) return true
  const aw = questTalkWords(a)
  const bw = questTalkWords(b)
  const inside = (x: readonly string[], y: readonly string[]): boolean => x.length > 0 && x.every((w) => y.includes(w))
  return inside(aw, bw) || inside(bw, aw)
}

/** The newer of two lines; `a` on a tie (an NPC's answer before the bare hail of the same second). */
const newer = (a: NpcTalkRow | undefined, b: NpcTalkRow | undefined): NpcTalkRow | undefined => (a === undefined || (b !== undefined && b.ts > a.ts) ? b : a)

/** A say that is only a hail of the NPC ("Hail", "Hail, Vira"). */
function hailSay(say: string | undefined, npc: string): boolean {
  const w = questTalkWords(say ?? '')
  if (w[0] !== 'hail') return false
  const rest = w.slice(1).join(' ')
  return rest === '' || rest === questTalkWords(questTalkNpcKey(npc)).join(' ')
}

/** The newest row after `after` passing `ok`. */
function newest(rows: readonly NpcTalkRow[], after: number, ok: (r: NpcTalkRow) => boolean): NpcTalkRow | undefined {
  let best: NpcTalkRow | undefined
  for (const r of rows) if (r.ts > after && (best === undefined || r.ts >= best.ts) && ok(r)) best = r
  return best
}

/** A [keyword] offers a topic; only the words around it say something. */
const namesOutside = (text: string, name: string): boolean =>
  ` ${questTalkWords(text.replace(/\[[^\]]*\]/g, ' ')).join(' ')} `.includes(` ${questTalkWords(name).join(' ')} `)

/** What one talk is checked against. */
export interface QuestTalkSpec {
  npc: string
  /** the words to say */
  say?: string
  /** the page's quote of the NPC's reply to them */
  reply?: string
  /** a talk with no words: what the NPC's line must name outside [brackets] (what the talk gives) */
  about?: readonly string[]
  /** a hail step's NPC: heard when the player hailed it, or it answered the player (THE RULE, "A HAIL STEP") */
  hail?: true
  /** the step's zone, or each it can be in: a hail or answer the log stamped with another zone is not this one */
  zone?: string | readonly string[]
}

/** The player's hail of the spec's NPC after `after`, in its zone, as a row with no answer. */
function hailedAfter(spec: QuestTalkSpec, hails: readonly HailRow[] | undefined, after: number): NpcTalkRow | undefined {
  const h = hailOf(hails, spec.npc)
  return h !== undefined && h.ts > after && zonesAgree(spec.zone, h.zone) ? hailRow(h) : undefined
}

/** The spec's NPC's newest answer to any say of the player after `after`, in its zone. */
function answeredAfter(spec: QuestTalkSpec, rows: readonly NpcTalkRow[] | undefined, after: number): NpcTalkRow | undefined {
  return rows === undefined ? undefined : newest(rowsOf(rows, spec.npc), after, (r) => zonesAgree(spec.zone, r.zone))
}

/** The newest line after `after` showing the talk happened (THE RULE, header); `hails` are the engine's `hails` rows. A
 *  hail heard only as the player's hail reads as a row with no answer (`text` ''). */
export function questTalkHeard(spec: QuestTalkSpec, rows: readonly NpcTalkRow[] | undefined, after = 0, hails?: readonly HailRow[]): NpcTalkRow | undefined {
  const hailed = hailedAfter(spec, hails, after)
  if (spec.hail === true) return newer(answeredAfter(spec, rows, after), hailed)
  const { reply, say } = spec
  const byHail = hailSay(say, spec.npc) ? hailed : undefined
  if (rows === undefined || rows.length === 0) return byHail
  const mine = rowsOf(rows, spec.npc)
  if (reply !== undefined && quoteWords(reply).length >= MIN_QUOTE) return newer(newest(mine, after, (r) => questReplyMatches(reply, r.text)), byHail)
  if (say !== undefined && questTalkWords(say).length > 0) return newer(newest(mine, after, (r) => questSaidMatches(say, r.said)), byHail)
  const hits = (spec.about ?? []).map((a) => newest(mine, after, (r) => namesOutside(r.text, a)))
  if (hits.length === 0 || hits.some((h) => h === undefined)) return undefined
  return hits.reduce((a, b) => ((b?.ts ?? 0) > (a?.ts ?? 0) ? b : a))
}

/** The page's quote of the NPC's reply to `say`: its say line with the same NPC and words. */
export function questTalkQuote(lines: readonly QuestSayLine[] | undefined, npc: string, say: string): string | undefined {
  const k = questTalkNpcKey(npc)
  const w = questTalkWords(say).join(' ')
  return lines?.find((l) => l.npc !== undefined && questTalkNpcKey(l.npc) === k && questTalkWords(l.say).join(' ') === w)?.reply
}

/** A Start card say line as a talk (its own quote); none when the page names no NPC for it. */
export function questSayLineTalk(l: QuestSayLine): QuestTalkSpec | undefined {
  return l.npc === undefined ? undefined : { npc: l.npc, say: l.say, ...(l.reply === undefined ? {} : { reply: l.reply }) }
}

/** A Start card's say lines, each with the newest line showing it said (undefined: not seen, or no NPC). */
export function questSayLinesHeard(
  lines: readonly QuestSayLine[] | undefined,
  rows: readonly NpcTalkRow[] | undefined,
  after = 0,
  hails?: readonly HailRow[]
): (NpcTalkRow | undefined)[] {
  return (lines ?? []).map((l) => {
    const spec = questSayLineTalk(l)
    return spec === undefined ? undefined : questTalkHeard(spec, rows, after, hails)
  })
}

/** A sub-quest's start talk with `npc`: its page's last say line to that NPC that quotes a reply. */
function startTalk(lines: readonly QuestSayLine[] | undefined, npc: string): QuestTalkSpec | undefined {
  const k = questTalkNpcKey(npc)
  const quoted = (lines ?? []).filter((l) => l.npc !== undefined && questTalkNpcKey(l.npc) === k && quoteWords(l.reply).length >= MIN_QUOTE)
  const last = quoted[quoted.length - 1]
  return last === undefined ? undefined : questSayLineTalk(last)
}

export type QuestTalkNode = Pick<QuestGraphNode, 'kind' | 'npc' | 'say' | 'item' | 'yields' | 'starts' | 'step'> & Partial<Pick<QuestGraphNode, 'hails' | 'zone' | 'zones'>>

/** A talk node the log can tick: an NPC, and words, sub-quests it starts, an item it gives, or NPCs to hail (the
 *  panel's hint). */
export function questTalkTracked(n: Pick<QuestGraphNode, 'kind' | 'npc' | 'say' | 'item' | 'yields' | 'starts'> & Partial<Pick<QuestGraphNode, 'hails'>>): boolean {
  if (n.kind !== 'talk' || n.npc === undefined) return false
  return (n.say ?? '').trim() !== '' || n.item !== undefined || [n.starts, n.yields, n.hails].some((l) => (l?.length ?? 0) > 0)
}

/** A line that only says to hail or talk to NPCs (an advice in brackets may lead it: "(At level 46) Talk to ..."). */
const HAIL_LEAD = /^\s*(?:\([^)]*\)\s*)?(?:hail|talk\s+(?:to|with)|speak\s+(?:to|with)|greet|meet(?:\s+with)?)\s+/i
/** Words saying a line wants more than a hail: something to ask, say, tell or agree to, which a page with no say gives
 *  no words for ("Hail Umvera Dekash and agree to gather information", "Talk to Brother Estle about the blessed oil"). */
const NEEDS_WORDS = /\b(?:ask|asks|say|says|tell|tells|agree|agrees|about|request|requests|answer)\b/i
/** Where the NPCs a hail line names end: their place, who they are, what for, the next clause. */
const NAMES_END = /\s(?:in|at|near|inside|outside|on|by|who|whom|for|from|to|then|so|until|when|while|and\s+then)\s|[.;:("“]|,\s*(?:who|then|so)\b/i

/** Where `name`'s words sit in `words` whole, at a start no longer name took (`used`), or -1. */
function nameAt(words: readonly string[], name: readonly string[], used: readonly boolean[]): number {
  if (name.length === 0) return -1
  for (let i = 0; i + name.length <= words.length; i++) {
    if (name.every((w, j) => words[i + j] === w && !used[i + j])) return i
  }
  return -1
}

/**
 * The NPCs a hail line names (THE RULE, "A HAIL STEP"): the step's own NPC first, then every NPC of the quest (`names`:
 * its steps' and say lines' NPCs) the line names before its place or its "who", in the line's order, each once; a
 * longer name wins its words ("Lich of Miragul" is not Miragul). Undefined when the line is no hail line.
 */
export function questHailNpcs(text: string, npc: string, names: readonly string[]): string[] | undefined {
  const lead = HAIL_LEAD.exec(text)
  if (lead === null) return undefined
  const rest = text.slice(lead[0].length)
  if (NEEDS_WORDS.test(rest)) return undefined
  const end = NAMES_END.exec(rest)
  const words = questTalkWords(end === null ? rest : rest.slice(0, end.index))
  const used = words.map(() => false)
  const byKey = new Map<string, string>()
  for (const n of [npc, ...names]) {
    const k = questTalkNpcKey(n)
    if (k !== '' && !byKey.has(k)) byKey.set(k, n)
  }
  const found: [number, string][] = []
  const longestFirst = [...byKey.entries()].sort((a, b) => questTalkWords(b[0]).length - questTalkWords(a[0]).length)
  for (const [k, n] of longestFirst) {
    const w = questTalkWords(k)
    const at = nameAt(words, w, used)
    if (at < 0) continue
    for (let j = 0; j < w.length; j++) used[at + j] = true
    found.push([at, n])
  }
  const own = questTalkNpcKey(npc)
  const others = found
    .sort((a, b) => a[0] - b[0])
    .map(([, n]) => n)
    .filter((n) => questTalkNpcKey(n) !== own)
  return [npc, ...others]
}

/** The talks a talk node stands for, every one to be heard; [] when the log cannot show it. */
export function questNodeTalks(n: QuestTalkNode, linesOf: (page: string) => readonly QuestSayLine[] | undefined): QuestTalkSpec[] {
  if (!questTalkTracked(n) || n.npc === undefined) return []
  const npc = n.npc
  if (n.say !== undefined && n.say.trim() !== '') {
    const reply = n.step === undefined ? undefined : questTalkQuote(linesOf(n.step.page), npc, n.say)
    return [{ npc, say: n.say, ...(reply === undefined ? {} : { reply }) }]
  }
  if (n.starts !== undefined && n.starts.length > 0) {
    const talks = n.starts.flatMap((page) => startTalk(linesOf(page), npc) ?? [])
    return talks.length === n.starts.length ? talks : []
  }
  return hailTalks(n) ?? [{ npc, about: n.yields ?? (n.item === undefined ? [] : [n.item]) }]
}

/** A hail step's talks: one per NPC it names, in its zone; undefined for any other talk. */
function hailTalks(n: QuestTalkNode): QuestTalkSpec[] | undefined {
  if (n.hails === undefined || n.hails.length === 0) return undefined
  const zone = n.zones ?? n.zone
  return n.hails.map((who) => ({ npc: who, hail: true as const, ...(zone === undefined ? {} : { zone }) }))
}

/** A talk step the log shows done, or a hail step of several NPCs that some of them are heard for (todo, "1 of 2"). */
export type QuestTalkVerdict = { state: 'done'; why: 'talk'; evidence: QuestNodeEvidence } | { state: 'todo'; evidence: QuestNodeEvidence }

/** What the talk rule reads beside the node: the `npcTalk` and `hails` rows, a page's say lines, the quest's last Start over. */
export interface QuestTalkInput {
  talks: readonly NpcTalkRow[] | undefined
  hails?: readonly HailRow[] | undefined
  linesOf: ((page: string) => readonly QuestSayLine[] | undefined) | undefined
  after: number
}

/** The log has any answer or hail to read. */
const hasRows = (x: QuestTalkInput): boolean => (x.talks?.length ?? 0) > 0 || (x.hails?.length ?? 0) > 0

/** A talk step the log shows done: every talk it stands for heard after `after`; the newest line is the evidence. A
 *  tick of false, the player's own untick, is checked before this and stays. A hail step says whom it heard. */
export function talkVerdict(n: QuestTalkNode, x: QuestTalkInput): QuestTalkVerdict | undefined {
  if (n.kind !== 'talk' || !hasRows(x)) return undefined
  const talks = questNodeTalks(n, x.linesOf ?? (() => undefined))
  if (talks.length === 0) return undefined
  const heard = talks.map((t) => questTalkHeard(t, x.talks, x.after, x.hails))
  const last = heard.reduce<NpcTalkRow | undefined>((a, b) => newer(a, b), undefined)
  if (last === undefined) return undefined
  const hails = talks.every((t) => t.hail === true) ? n.hails : undefined
  if (hails !== undefined) return hailVerdict(hails, heard, last)
  if (heard.some((h) => h === undefined)) return undefined
  return { state: 'done', why: 'talk', evidence: { ts: last.ts, npc: last.npc, reply: last.text } }
}

/** A hail step's verdict: done once every NPC is heard (the newest line its evidence), else whom the log heard so far. */
function hailVerdict(hails: readonly string[], heard: readonly (NpcTalkRow | undefined)[], last: NpcTalkRow): QuestTalkVerdict {
  const said = { talked: hails.filter((_, i) => heard[i] !== undefined), talkTo: hails }
  if (heard.some((h) => h === undefined)) return { state: 'todo', evidence: { ts: last.ts, ...said } }
  return { state: 'done', why: 'talk', evidence: { ts: last.ts, npc: last.npc, ...(last.text === '' ? {} : { reply: last.text }), ...said } }
}
