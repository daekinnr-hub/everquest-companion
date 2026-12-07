// shared/chatMentions.ts — the Chat tab's quick filters (owner, 2026-12-06: "how about some filter categories.
// Channels: (Tells: 0) (Group 0) etc.... Quick Filters: (Mentions Item) (Mentions NPC) (Mentions Zone) etc?").
// PURE, relative imports only, so the node test runner loads it.
//
// TWO KINDS OF TEST, BY COST.
//   names   item, NPC and zone names: a text is matched against an index of thousands of names. The indexes live in
//           main (main/chatMentions.ts holds the committed item DB and the mob catalog), so these are asked of main,
//           and only when a chip needs them: once per distinct message, cached, chunked (features/chat/
//           useChatMentions.ts).
//   cheap   your name, a location, WTS/WTB, LFG/LFM: one regular expression each, run in the renderer.
//
// THE NAME RULES are the item links' (shared/itemTextMatch.ts): case folded, whole words, longest name first, and no
// match on a one-word name of 4 letters or fewer that is an everyday word. Two more for NPCs and zones, whose names
// collide with ordinary words far more than items do:
//   - a mob named with an article ("a gnoll", "an ice giant") is a kind of mob, not a mention of someone: left out;
//   - a one-word NPC or zone name only counts written with its capital ("Terror", not "terror"; "Amber" the NPC, not
//     "amber" the colour), the way chat names a person.

import { buildItemTextIndex, findItemSpans, type ItemSpan, type ItemTextIndex } from './itemTextMatch'

export type MentionKind = 'item' | 'npc' | 'zone' | 'you' | 'loc' | 'trade' | 'lfg'

/** The kinds main answers (the name indexes), as bits of one number per message. */
export type NameKind = 'item' | 'npc' | 'zone'
export const NAME_KINDS: readonly NameKind[] = ['item', 'npc', 'zone']
export const NAME_BIT: Record<NameKind, number> = { item: 1, npc: 2, zone: 4 }

export const isNameKind = (k: MentionKind): k is NameKind => k === 'item' || k === 'npc' || k === 'zone'

/** The quick filters in chip order, with their words. */
export const MENTION_CHIPS: readonly { kind: MentionKind; label: string; hint: string }[] = [
  { kind: 'item', label: 'Mentions item', hint: 'Messages that name an item' },
  { kind: 'npc', label: 'Mentions NPC', hint: 'Messages that name an NPC or a named mob (not "a gnoll")' },
  { kind: 'zone', label: 'Mentions zone', hint: 'Messages that name a zone, or a short form players type (PoH, Seb, Guk)' },
  { kind: 'you', label: 'Mentions you', hint: "Other players' messages that say your character's name" },
  { kind: 'loc', label: 'Has a location', hint: 'Messages with a /loc spot in them ("+2513, +920", "loc 123, -456")' },
  { kind: 'trade', label: 'WTS / WTB', hint: 'Buying and selling (WTS, WTB, WTT)' },
  { kind: 'lfg', label: 'LFG / LFM', hint: 'Looking for group, or for more' }
]

export const MENTION_KIND_SET: ReadonlySet<string> = new Set(MENTION_CHIPS.map((c) => c.kind))

/** A name found in a text, and which index found it. */
export interface MentionSpan extends ItemSpan {
  kind: MentionKind
}

const ARTICLE = /^(?:a|an)\s/i

const isUpper = (ch: string | undefined): boolean => ch !== undefined && ch !== ch.toLowerCase() && ch === ch.toUpperCase()

/**
 * One-word NPC names that are ordinary words, so chat says them without meaning the NPC. Measured 2026-12-06 on the
 * owner's archived chat (99,021 messages): of the catalog's 959 one-word NPC names, these were seen as plain words;
 * the ones that are real names players type (Innoruuk, Trakanon, Tunare, Terror, Dread, Fright...) stay.
 */
const NPC_COMMON_WORDS: ReadonlySet<string> = new Set(
  ('beef bit deep dinner doo doom dun dune executioner fang glucose gorge human jade jinx life librarian mac mammoth ' +
    'midnight not one pass rain shall seeks spice stitch three thumper two undertow various zero you').split(' ')
)

/**
 * The NPC index: the catalog's proper names. Left out: a mob named with an article ("a gnoll"), a name written all
 * lower case (a generic mob: "guano harvester"), a one-word name in capitals ("YOU", "NOT": the catalog's oddities)
 * and a one-word name that is an ordinary word (NPC_COMMON_WORDS).
 */
export function buildNpcTextIndex(names: Iterable<string>): ItemTextIndex {
  const kept: string[] = []
  for (const raw of names) {
    const n = raw.trim()
    if (n.length < 3 || ARTICLE.test(n) || !isUpper(n[0])) continue
    if (!n.includes(' ') && (n === n.toUpperCase() || NPC_COMMON_WORDS.has(n.toLowerCase()))) continue
    kept.push(n)
  }
  return buildItemTextIndex(kept)
}

/**
 * The short forms players type for zones (the full names and their aliases come from shared/zones.ts). Three letters
 * or more, and none an everyday word, so "hate" or "fear" in a sentence is not a zone.
 */
export const CHAT_ZONE_SHORTHANDS: readonly string[] = [
  'PoH', 'PoF', 'PoSky', 'Sebilis', 'Seb', 'Kael', 'Guk', 'Lguk', 'Uguk', 'Sola', 'Solb', 'Sol A', 'Sol B', 'Kedge',
  'Karnors', 'Chardok', 'Velks', 'Najena', 'Unrest', 'Mistmoore', 'Befallen', 'Crushbone', 'Highkeep', 'Nek',
  'NRo', 'SRo', 'OoT', 'BBM', 'EFP', 'WFP', 'Kurns', 'Droga', 'Nurga', 'Sebilis Expedition'
]

/** The zone index from the zone table's names and aliases, plus the chat short forms. */
export function buildZoneTextIndex(names: Iterable<string>): ItemTextIndex {
  return buildItemTextIndex([...names, ...CHAT_ZONE_SHORTHANDS].filter((n) => n.trim().length >= 3))
}

/**
 * The names of `index` in `text`, as names: a one-word name counts only written with its capital ("Terror", not
 * "terror"), and a name starting "The" only with the next word's capital ("The Hole", not "in the hole").
 */
export function findProperSpans(text: string, index: ItemTextIndex): ItemSpan[] {
  return findItemSpans(text, index).filter((s) => {
    if (!s.name.includes(' ')) return isUpper(text[s.start])
    if (/^the\s/i.test(s.name)) return isUpper(text[s.start + s.name.indexOf(' ') + 1])
    return true
  })
}

/** The indexes main holds. */
export interface MentionIndexes {
  item: ItemTextIndex
  npc: ItemTextIndex
  zone: ItemTextIndex
}

/** The name-kind bits of one text (NAME_BIT). */
export function nameBits(text: string, idx: MentionIndexes): number {
  let bits = 0
  if (findItemSpans(text, idx.item).length > 0) bits |= NAME_BIT.item
  if (findProperSpans(text, idx.npc).length > 0) bits |= NAME_BIT.npc
  if (findProperSpans(text, idx.zone).length > 0) bits |= NAME_BIT.zone
  return bits
}

/** The NPC and zone names in one text, left to right, for the highlight (items have their own links). */
export function nameSpans(text: string, idx: Pick<MentionIndexes, 'npc' | 'zone'>): MentionSpan[] {
  const out: MentionSpan[] = [
    ...findProperSpans(text, idx.npc).map((s) => ({ ...s, kind: 'npc' as const })),
    ...findProperSpans(text, idx.zone).map((s) => ({ ...s, kind: 'zone' as const }))
  ]
  out.sort((a, b) => a.start - b.start || b.end - a.end)
  // never overlapping: a name inside an earlier, longer one is dropped ("Lord Nagafen" over "Nagafen's Lair" pieces)
  const kept: MentionSpan[] = []
  for (const s of out) if (kept.length === 0 || s.start >= kept[kept.length - 1].end) kept.push(s)
  return kept
}

// ---- the cheap tests, run in the renderer ----

/**
 * A /loc spot written in chat: two numbers with a comma, and something that says they are a spot: the word "loc"
 * before them, a sign on either ("+2513, +920", "-6450, 2834"), or brackets around them ("(733, 153)"). Plain
 * "100, 200" is too often a price or a count to be read as a place.
 */
const LOC_RE = /(?:\bloc\s*:?\s*\(?\s*[+-]?\d{1,5}(?:\.\d+)?\s*,\s*[+-]?\d{1,5}(?:\.\d+)?|[+-]\d{1,5}(?:\.\d+)?\s*,\s*[+-]?\d{1,5}(?:\.\d+)?|\b\d{1,5}(?:\.\d+)?\s*,\s*[+-]\d{1,5}(?:\.\d+)?|\(\s*[+-]?\d{2,5}(?:\.\d+)?\s*,\s*[+-]?\d{2,5}(?:\.\d+)?\s*\))/gi

/** Buying and selling: the noise filter's own trade words (shared/chatNoise.ts DEFAULT_NOISE_RULES 'trade'). */
const TRADE_RE = /\b(?:wts|wtb|wtt)\b/gi

/** Looking for a group or for more ("lfg", "lfm", "lf2m", "looking for group"). */
const LFG_RE = /\b(?:lfg|lfm|lf\d+m|looking for (?:a )?group)\b/gi

const escapeRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** The character's name as a whole word, any case; null without a name. */
export function youPattern(name: string | null | undefined): RegExp | null {
  const n = (name ?? '').trim()
  return n.length < 2 ? null : new RegExp(`(?<![\\p{L}\\p{N}])${escapeRe(n)}(?![\\p{L}\\p{N}])`, 'giu')
}

function spansOf(text: string, re: RegExp, kind: MentionKind): MentionSpan[] {
  const out: MentionSpan[] = []
  re.lastIndex = 0
  for (let m = re.exec(text); m !== null; m = re.exec(text)) {
    if (m[0].length === 0) {
      re.lastIndex++
      continue
    }
    out.push({ start: m.index, end: m.index + m[0].length, name: m[0], kind })
  }
  return out
}

/** The cheap kinds one message holds, with where (for the highlight). `you` is never the player's own line. */
export function cheapSpans(text: string, you: RegExp | null, mine: boolean): MentionSpan[] {
  return [
    ...(you !== null && !mine ? spansOf(text, you, 'you') : []),
    ...spansOf(text, LOC_RE, 'loc'),
    ...spansOf(text, TRADE_RE, 'trade'),
    ...spansOf(text, LFG_RE, 'lfg')
  ]
}

/** Does the message hold the cheap kind? */
export function hasCheap(kind: Exclude<MentionKind, NameKind>, text: string, you: RegExp | null, mine: boolean): boolean {
  const re = kind === 'you' ? (mine ? null : you) : kind === 'loc' ? LOC_RE : kind === 'trade' ? TRADE_RE : LFG_RE
  if (re === null) return false
  re.lastIndex = 0
  return re.test(text)
}

/** A stored quick-filter list, cleaned (unknown kinds dropped, no repeats). */
export function readMentionKinds(raw: unknown): MentionKind[] {
  if (!Array.isArray(raw)) return []
  return [...new Set(raw.filter((k): k is MentionKind => typeof k === 'string' && MENTION_KIND_SET.has(k)))]
}

// ---- the filter and its counts ----

/** One message as the quick filters read it. */
export interface MentionRow {
  m: string
  /** the player's own line (shared/chat.ts isMine) */
  mine: boolean
}

/**
 * Does the message hold `kind`? A name kind reads main's bits (`bits` undefined = not answered yet, so not kept until
 * it is); a cheap kind tests the text here.
 */
export function rowHas(kind: MentionKind, row: MentionRow, bits: number | undefined, you: RegExp | null): boolean {
  if (isNameKind(kind)) return bits !== undefined && (bits & NAME_BIT[kind]) !== 0
  return hasCheap(kind, row.m, you, row.mine)
}

/** The rows holding EVERY switched-on kind (each chip narrows, as the channel chips and the search do). */
export function filterMentions<R extends MentionRow>(rows: readonly R[], kinds: readonly MentionKind[], bitsOf: (text: string) => number | undefined, you: RegExp | null): R[] {
  if (kinds.length === 0) return [...rows]
  return rows.filter((r) => {
    const bits = bitsOf(r.m)
    return kinds.every((k) => rowHas(k, r, bits, you))
  })
}

/** Each chip's count over `rows`: a name kind counts only answered rows, and says how many are still unanswered. */
export function mentionCounts(rows: readonly MentionRow[], bitsOf: (text: string) => number | undefined, you: RegExp | null): { counts: Record<MentionKind, number>; unanswered: number } {
  const counts: Record<MentionKind, number> = { item: 0, npc: 0, zone: 0, you: 0, loc: 0, trade: 0, lfg: 0 }
  let unanswered = 0
  for (const r of rows) {
    const bits = bitsOf(r.m)
    if (bits === undefined) unanswered++
    else {
      if (bits & NAME_BIT.item) counts.item++
      if (bits & NAME_BIT.npc) counts.npc++
      if (bits & NAME_BIT.zone) counts.zone++
    }
    if (hasCheap('you', r.m, you, r.mine)) counts.you++
    if (hasCheap('loc', r.m, you, r.mine)) counts.loc++
    if (hasCheap('trade', r.m, you, r.mine)) counts.trade++
    if (hasCheap('lfg', r.m, you, r.mine)) counts.lfg++
  }
  return { counts, unanswered }
}

/** A piece of a message to draw marked: an item link, or a quick filter's match. */
export interface MarkPiece {
  start: number
  end: number
  name: string
  kind: MentionKind | 'link'
}

/**
 * The marked pieces of one message, left to right, never overlapping: the item links (always drawn), and the
 * NPC/zone and cheap matches of the chips that are on. An item link wins its place; otherwise the earliest, longest.
 */
export function markedPieces(links: readonly ItemSpan[], named: readonly MentionSpan[], cheap: readonly MentionSpan[], active: ReadonlySet<MentionKind>): MarkPiece[] {
  const all: MarkPiece[] = links.map((s) => ({ ...s, kind: 'link' as const }))
  for (const s of named) if (active.has(s.kind)) all.push(s)
  for (const s of cheap) if (active.has(s.kind)) all.push(s)
  all.sort((a, b) => a.start - b.start || (a.kind === 'link' ? -1 : b.kind === 'link' ? 1 : b.end - a.end))
  const kept: MarkPiece[] = []
  for (const p of all) if (kept.length === 0 || p.start >= kept[kept.length - 1].end) kept.push(p)
  return kept
}
