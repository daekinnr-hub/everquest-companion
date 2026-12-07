// chatMentions.ts — the Chat tab's name quick filters, answered in main (owner, 2026-12-06: "Quick Filters: (Mentions
// Item) (Mentions NPC) (Mentions Zone) etc?"). Main holds the committed item DB and the mob catalog, so the three
// name indexes are built here once, on the first ask, and the renderer sends the message texts it needs, in chunks
// (features/chat/useChatMentions.ts): bits per text for the filter and its counts, and the NPC/zone spans of the
// rows on screen for the highlight. The rules are shared/chatMentions.ts's.

import { itemTextIndex } from './itemLookup'
import { readCorpus } from './data/corpusFiles'
import { ZONES } from '../shared/zones'
import { buildNpcTextIndex, buildZoneTextIndex, nameBits, nameSpans, type MentionIndexes, type MentionSpan } from '../shared/chatMentions'

/** At most this many texts per ask (a chunk: the renderer walks a history in steps), and this many characters each. */
export const MENTION_ASK_MAX = 2000
const TEXT_MAX_CHARS = 2000
/** The highlight's asks are a screen of rows. */
const SPAN_ASK_MAX = 200

let indexes: MentionIndexes | null = null

interface MobFile {
  mobs: { page: string; name?: string }[]
}

/** The three indexes, built on the first ask (items ~12k names, mobs ~8k, zones a few hundred). */
export function mentionIndexes(): MentionIndexes {
  if (indexes !== null) return indexes
  const mobs = (readCorpus('mobs') as MobFile).mobs
  const zoneNames = ZONES.flatMap((z) => [z.name, ...(z.aliases ?? []), ...(z.mobCatalogNames ?? [])])
  indexes = {
    item: itemTextIndex(),
    npc: buildNpcTextIndex(mobs.map((m) => m.name ?? m.page)),
    zone: buildZoneTextIndex(zoneNames)
  }
  return indexes
}

const textsOf = (texts: unknown, max: number): string[] =>
  Array.isArray(texts) ? texts.slice(0, max).map((t) => (typeof t === 'string' ? t.slice(0, TEXT_MAX_CHARS) : '')) : []

/** The name bits (shared/chatMentions.ts NAME_BIT) of each text. Not an array: answers nothing. */
export function chatMentionBits(texts: unknown): number[] {
  const idx = mentionIndexes()
  return textsOf(texts, MENTION_ASK_MAX).map((t) => (t === '' ? 0 : nameBits(t, idx)))
}

/** The NPC and zone names in each text, for the highlight of the rows on screen. */
export function chatMentionSpans(texts: unknown): MentionSpan[][] {
  const idx = mentionIndexes()
  return textsOf(texts, SPAN_ASK_MAX).map((t) => (t === '' ? [] : nameSpans(t, idx)))
}
