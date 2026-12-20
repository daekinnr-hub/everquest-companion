// shared/gapNpcGifts.ts — an item an NPC hands over when the player says a keyword (owner, 2026-12-04:
// "i just talked to an NPC and said specific names and got books but the app doesn't know that. how do
// i get it to relate that?"; then "you can get the rest from my log and my SAY messages").
//
// THE GAME PRINTS NO GIVE LINE (MEASURED.md, "Items an NPC hands over for a keyword"): Librarian Kesler
// answered four topics and handed four books with his words alone; each book's name first shows in a
// merchant's offer a minute later. So the giver is read off the NPC visits the engine serves (the
// snapshot's `talks`, gaps_exchanges.rs) and each item row's first mention:
//   * AN ITEM first named by a merchant's offer or a hand-in (`appraised`, `offered`), with no give line
//     naming its giver (`questFacts.givenBy`). A loot, buy, combine, forage or catch is a source itself.
//   * A SAY the NPC answered within ANSWER_MS, GIFT_MS or less before the item's first mention.
//   * PAIRED by the words the item's name shares with the say (the hole -> History of the Hole), best
//     first, one say per item; then the items left, oldest first, to the says left whose answer hands
//     something over (`Here you are`, `Take this`), by time.
//   * NO TURN-IN: a say to the NPC the item was later handed to is no gift of it (Karam Dragonforge asked
//     for the ring he was given), unless that answer hands over the item by name (Sealed Sack).
//   * THE LEAD-IN: the says before it whose answer named it (`care for any books` lists `the hole`).
// Filled into the new page's dropsfrom as a suggestion: the details say "from your log, check before
// saving" and one click leaves it out (gapEdits.ts `noGiver`). Never sent to the drop database.
//
// A GIVE LINE (`You have been given: X` after the NPC's words, gaps_quests.rs `givenBy`) names its giver
// outright; it goes in dropsfrom the same way (owner, 2026-12-05: "sure? your thoughts?", moved out of
// `|notes`), `lineGift`. A KNOWN item the engine serves as `given` proof is paired here too; its page's
// Update row is gapGiftUpdates.ts.

import type { GapRow } from './gaps'
import type { TalkVisit } from './gapForcedQuests'
import { questFactsOf, type ItemQuestFacts } from './itemQuestFacts'
import { stampOf } from './gapTimes'

/** The engine's domain for a KNOWN item an NPC handed over (gaps_quests.rs `handed_over`); never shown as a domain of its own. */
export const GIVEN_PROOF = 'given'

/** The giver of one item, as the rows carry it (`npcGift`). */
export interface NpcGift {
  npc: string
  zone?: string
  /** What the player said to get it. */
  said: string
  /** The says before it that led there, oldest first. */
  after: string[]
  /** When it was said, the log's stamp; '' for a give line (the engine serves no time for it). */
  at: string
  /** `words`: the item's name shares words with the say; `order`: paired by time alone; `line`: the game's give line;
   *  `quest`: a quest page's talk step that hands it over (gapQuestGifts.ts). */
  by: 'words' | 'order' | 'line' | 'quest'
  /** A give line's quest, for the words when nothing was said; a quest step's page. */
  quest?: string
}

/** One giver line of a page's dropsfrom, under its zone (gapDropsFromUpdates.ts `zoneBlocks`). */
export interface GiftSeen {
  zone: string
  npc: string
  /** `Gives it to you when you say "..."`. */
  words: string
}

/** The row's giver; read here rather than typed on `GapRow`, which sits at its size bar. */
export const npcGiftOf = (row: object): NpcGift | undefined => (row as { npcGift?: NpcGift }).npcGift

/** An answer prints in the say's second or the next (gaps_dialogue.rs; one of 124 measured took 5 s). */
const ANSWER_MS = 5_000
/** The item's first mention after the say: Kesler's books 54 to 78 s, the Sealed Sack 14 s. */
export const GIFT_MS = 10 * 60_000
const LEAD_IN_CAP = 4

/** The first mentions that are no source of their own: a merchant's offer for it, a hand-in. */
const SOURCELESS = new Set(['appraised', 'offered'])

/** A hand-over in the NPC's words: Kesler's four answers and Metallurgist Mirakzin's (owner's log). */
const HANDOVER = /\b(?:here you (?:are|go)|take (?:this|these|it)|here is|here's|have this|i hope you (?:enjoy|get))\b/i

const STOP = new Set(['a', 'an', 'the', 'of', 'and', 'or', 'to', 'in', 'on', 'for', 'with', 'at', 'by', 'from', 'is', 'it', 'you', 'your', 'my', 'me', 'what', 'about', 'any'])

const folded = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

/** The words a name and a say are matched on: no small words, a plural's `s` off. */
function wordsOf(s: string): Set<string> {
  const words = folded(s).split(' ').filter((w) => w.length > 1 && !STOP.has(w))
  return new Set(words.map((w) => (w.length > 3 && w.endsWith('s') ? w.slice(0, -1) : w)))
}

/** The share of words the two hold in common, 0 to 1. */
function overlap(a: ReadonlySet<string>, b: ReadonlySet<string>): number {
  const both = [...a].filter((w) => b.has(w)).length
  return both === 0 ? 0 : both / (a.size + b.size - both)
}

/** Whether `text` holds `phrase` as whole words, case and punctuation aside. */
const holds = (text: string, phrase: string): boolean => folded(phrase) !== '' && ` ${folded(text)} `.includes(` ${folded(phrase)} `)

/** A local stamp (`2026-12-04 23:21:54`) as epoch ms, the clock the engine's `ms` keeps. */
const stampMs = (stamp: string): number => new Date(stamp.replace(' ', 'T')).getTime()

/** One answered say of a visit. */
interface Say {
  npc: string
  zone?: string
  said: string
  ms: number
  answer: string
  after: string[]
  /** What the player handed this NPC in any visit, folded. */
  handedIn: ReadonlySet<string>
  /** Its visit printed a give line: that say's gift is named already. */
  gave: boolean
}

/** The says before `k` that led to it, each named in the answer of the one before. */
function leadIn(says: readonly Omit<Say, 'after'>[], k: number): string[] {
  const out: string[] = []
  let to = says[k]
  for (let j = k - 1; j >= 0 && out.length < LEAD_IN_CAP; j--) {
    if (holds(says[j].answer, to.said)) {
      out.unshift(says[j].said)
      to = says[j]
    }
  }
  return out
}

/** A visit's says the NPC answered, with what it answered. A hail is no say. */
function visitSays(v: TalkVisit, handedIn: ReadonlySet<string>): Say[] {
  const says: Omit<Say, 'after'>[] = []
  v.talk.forEach((t, i) => {
    if (t.who !== 'You' || t.ms === undefined || t.text.startsWith('Hail, ')) return
    const ms = t.ms
    const next = v.talk.slice(i + 1)
    const end = next.findIndex((n) => n.who === 'You')
    const answer = (end < 0 ? next : next.slice(0, end)).filter((n) => n.ms !== undefined && n.ms - ms <= ANSWER_MS).map((n) => n.text)
    if (answer.length > 0) says.push({ npc: v.npc, ...(v.zone === undefined ? {} : { zone: v.zone }), said: t.text, ms, answer: answer.join(' '), handedIn, gave: (v.given ?? []).length > 0 })
  })
  return says.map((s, k) => ({ ...s, after: leadIn(says, k) }))
}

/** Every answered say of the visits, by NPC with what was handed to it. */
function allSays(visits: readonly TalkVisit[]): Say[] {
  const handed = new Map<string, Set<string>>()
  for (const v of visits) for (const item of v.offered ?? []) handed.set(v.npc, (handed.get(v.npc) ?? new Set()).add(folded(item)))
  return visits.flatMap((v) => visitSays(v, handed.get(v.npc) ?? new Set()))
}

/** An item looking for its giver: its name and its first mention. */
export interface GiftItem {
  name: string
  firstMs: number
}

/** How well a say fits an item: 2 for a hand-over naming it, else the words shared; 0 when it cannot be its gift. */
function fit(item: GiftItem, say: Say): number {
  const gap = item.firstMs - say.ms
  if (gap < 0 || gap > GIFT_MS) return 0
  const namesIt = HANDOVER.test(say.answer) && holds(say.answer, item.name)
  if (namesIt) return 2
  if (say.handedIn.has(folded(item.name))) return 0
  return overlap(wordsOf(item.name), wordsOf(say.said))
}

const giftOf = (s: Say, by: NpcGift['by']): NpcGift => ({ npc: s.npc, ...(s.zone === undefined ? {} : { zone: s.zone }), said: s.said, after: s.after, at: stampOf(s.ms), by })

/** Each item's giver, by its name: by shared words, best first, then the rest by time. */
export function npcGifts(items: readonly GiftItem[], visits: readonly TalkVisit[]): Map<string, NpcGift> {
  const says = allSays(visits)
  const pairs = items.flatMap((item) => says.map((say) => ({ item, say, score: fit(item, say) }))).filter((p) => p.score > 0)
  pairs.sort((a, b) => b.score - a.score || a.item.firstMs - a.say.ms - (b.item.firstMs - b.say.ms))
  const out = new Map<string, NpcGift>()
  const used = new Set<Say>()
  for (const p of pairs) {
    if (out.has(p.item.name) || used.has(p.say)) continue
    out.set(p.item.name, giftOf(p.say, 'words'))
    used.add(p.say)
  }
  // The rest by time: an item left, oldest first, to the earliest hand-over left before it.
  const handovers = says.filter((s) => !used.has(s) && !s.gave && HANDOVER.test(s.answer)).sort((a, b) => a.ms - b.ms)
  for (const item of [...items].filter((i) => !out.has(i.name)).sort((a, b) => a.firstMs - b.firstMs)) {
    const s = handovers.find((h) => !used.has(h) && !h.handedIn.has(folded(item.name)) && item.firstMs >= h.ms && item.firstMs - h.ms <= GIFT_MS)
    if (s === undefined) continue
    out.set(item.name, giftOf(s, 'order'))
    used.add(s)
  }
  return out
}

/** An item row (or a known item's `given` proof) whose first mention names no source and no give line names its giver. */
const looksGiven = (r: GapRow): boolean => (r.domain === 'item' || (r.domain as string) === GIVEN_PROOF) && SOURCELESS.has(r.kinds[0] ?? '') && questFactsOf(r)?.givenBy === undefined

/** The give line's giver (gaps_quests.rs `givenBy`: the NPC that spoke last before `You have been given:`), as a gift; none for a guess. */
export function lineGift(facts: ItemQuestFacts | undefined): NpcGift | undefined {
  const g = facts?.givenBy
  if (g === undefined || g.guess === true) return undefined
  const words = g.keywords ?? []
  const quest = facts?.quests?.[0]
  return { npc: g.npc, ...(g.zone === undefined ? {} : { zone: g.zone }), said: words.at(-1) ?? '', after: words.slice(0, -1), at: '', by: 'line', ...(quest === undefined ? {} : { quest }) }
}

/** The row's giver: paired from the visits, else its give line's. */
export const rowGift = (row: object): NpcGift | undefined => npcGiftOf(row) ?? lineGift(questFactsOf(row))

/** The rows with each item's giver on it (`npcGift`); the same array when the visits give none. */
export function withNpcGifts(rows: readonly GapRow[], visits: readonly TalkVisit[] | undefined): GapRow[] {
  const items = (visits ?? []).length === 0 ? [] : rows.filter(looksGiven).map((r) => ({ name: r.name, firstMs: stampMs(r.first) })).filter((i) => Number.isFinite(i.firstMs))
  const gifts = items.length === 0 ? new Map<string, NpcGift>() : npcGifts(items, visits ?? [])
  if (gifts.size === 0) return rows as GapRow[]
  return rows.map((r) => {
    const g = looksGiven(r) ? gifts.get(r.name) : undefined
    return g === undefined ? r : ({ ...r, npcGift: g } as GapRow)
  })
}

/** The says that got it, oldest first; none for a give line with no words before it. */
const saysOf = (g: NpcGift): string[] => [...g.after, g.said].filter((s) => s !== '')

/** The says, quoted: `"care for any books", then "the hole"`. */
const quoted = (says: readonly string[]): string => says.map((s) => `"${s}"`).join(', then ')

/** The page's words after the NPC's link (WIKI.md, "Item handed out by an NPC"). */
export function giftWords(g: NpcGift): string {
  const says = saysOf(g)
  if (says.length > 0) return `Gives it to you when you say ${quoted(says)}`
  return g.quest === undefined ? 'Gives it to you' : `Gives it to you during the [[${g.quest}]] quest`
}

/** The row's details line: who, where, what was said, when. A quest step's: whose item it is first. */
export function giftLine(g: NpcGift): string {
  const zone = g.zone === undefined || g.zone === '' ? '' : ` in ${g.zone}`
  const says = saysOf(g)
  if (g.by === 'quest') return `${g.quest ?? 'Quest'} item, given by ${g.npc}${zone}${says.length > 0 ? ` when you say ${quoted(says)}` : ''}`
  const when = says.length > 0 ? ` when you said ${quoted(says)}` : g.quest === undefined ? '' : ` during ${g.quest}`
  const at = g.at === '' ? '' : ` (${g.at.slice(0, 16)})`
  return `Given by ${g.npc}${zone}${when}${at}`
}

/** Where the giver came from, for the note beside it: the player's log, or the quest's wiki page. */
export function giftSource(g: NpcGift): string {
  if (g.by === 'quest') return "From the quest's wiki page, check before saving."
  return g.by === 'order' ? 'From your log by time only, check before saving.' : 'From your log, check before saving.'
}

/** The page's giver, unless the player left it out (gapEdits.ts `noGiver`); zones as the wiki spells them. */
export function giftFacts(row: GapRow, zoneName: (raw: string) => string): { gifts?: GiftSeen[] } {
  const g = rowGift(row)
  if (g === undefined || row.edit?.noGiver === true) return {}
  return { gifts: [{ zone: g.zone === undefined ? '' : zoneName(g.zone), npc: g.npc, words: giftWords(g) }] }
}
