// shared/gapQuestGifts.ts — an Items row's giver from the quest data, when the log shows none (owner, 2026-12-10: the
// Small Gem row, "Seen as: appraised; held 1", did not know it came from the Shaman Epic Quest). The game printed no
// receive line: at 2026-12-08 21:14:19 a greater spirit only says "... give him this gem ...", and the item's name first
// shows two days later in a merchant's offer, too late for the say pairing (gapNpcGifts.ts `GIFT_MS`). The quest page
// says it: "Hail the greater spirit after the wait" (a talk, a greater spirit, Erud's Crossing) receives "A Small Gem".
//
// WHICH STEPS: a TALK whose NPC hands the item over (`receives`). A give step's NPC trades it back, a trade the log
// prints, and a kill or loot step is a drop, not a gift. WHICH NAMES: the quest's words and the game's spelling of them
// (quests/questItemSpelling.ts: `Small Gem` for the page's `A Small Gem`). WHICH ROWS: an item row with no source of its
// own (only offered, appraised, sold, destroyed, held or captured) and no giver from the log (a paired say, a give
// line: those are the player's own and stay). One step only: two NPCs or two quests for one name is no answer, and the
// row is left as it was.
//
// The giver goes in the new page's `|dropsfrom` as any giver does (WIKI.md, "Item handed out by an NPC"; gapNpcGifts.ts
// `giftFacts`), the quest in `|relatedquests` (itemQuestFacts.ts: the row's `questFacts.quests`); the row's details say
// so, and one click leaves the giver out (gapEdits.ts `noGiver`).

import type { GapKind, GapRow } from './gaps'
import { lineGift, npcGiftOf, type NpcGift } from './gapNpcGifts'
import { questFactsOf, type ItemQuestFacts } from './itemQuestFacts'
import { questCountKey } from './quests/questEvidence'
import { questItemGameSpelling } from './quests/questItemSpelling'
import type { QuestDetailIndex, QuestItemIndex, QuestStep } from './quests/types'

/** One talk step that hands the item over. */
export interface QuestGift {
  npc: string
  zone?: string
  /** the quest page */
  quest: string
  /** what the step says to say, as written (`Hail, a lesser spirit; Yes; ...`) */
  say?: string
}

/** Each name's key (`questCountKey`: the quest's words and the game's spelling) -> the talk steps that hand it over. */
export type QuestGiftIndex = ReadonlyMap<string, readonly QuestGift[]>

/** The step's gift, the quest page with it. */
function giftOf(s: QuestStep, quest: string): QuestGift | undefined {
  if (s.kind !== 'talk' || s.npc === undefined || s.npc.trim() === '') return undefined
  return { npc: s.npc, ...(s.zone === undefined ? {} : { zone: s.zone }), quest, ...(s.say === undefined ? {} : { say: s.say }) }
}

const sameGift = (a: QuestGift, b: QuestGift): boolean => a.npc === b.npc && a.quest === b.quest && a.zone === b.zone

const INDEX = new WeakMap<QuestDetailIndex, WeakMap<QuestItemIndex, QuestGiftIndex>>()

/** Every talk step's gift by the item's keys. One answer per data load. */
export function questGiftIndex(data: { details: QuestDetailIndex; items: QuestItemIndex }): QuestGiftIndex {
  const byItems = INDEX.get(data.details) ?? new WeakMap<QuestItemIndex, QuestGiftIndex>()
  INDEX.set(data.details, byItems)
  const known = byItems.get(data.items)
  if (known !== undefined) return known
  const out = new Map<string, QuestGift[]>()
  const add = (key: string, g: QuestGift): void => {
    const list = out.get(key) ?? []
    if (!list.some((x) => sameGift(x, g))) out.set(key, [...list, g])
  }
  const steps = Object.entries(data.details).flatMap(([quest, d]) => (d.steps ?? []).map((s) => ({ s, g: giftOf(s, quest) })))
  for (const { s, g } of steps) if (g !== undefined) for (const key of receivedKeys(s, data.items)) add(key, g)
  byItems.set(data.items, out)
  return out
}

/** The keys of what a step yields: each item's words and the game's spelling of them. */
function receivedKeys(s: QuestStep, items: QuestItemIndex): string[] {
  return (s.receives ?? []).flatMap((item) => {
    const game = questItemGameSpelling(item, items[item])
    return (game === undefined ? [item] : [item, game]).map(questCountKey)
  })
}

/** The kinds that name no source: the row saw the item, but not where it came from. */
const NO_SOURCE: ReadonlySet<GapKind> = new Set<GapKind>(['appraised', 'offered', 'sold', 'destroyed', 'held', 'captured'])

/** An item row with no source of its own and no giver from the log. */
const wantsGiver = (r: GapRow): boolean => r.domain === 'item' && r.kinds.length > 0 && r.kinds.every((k) => NO_SOURCE.has(k)) && npcGiftOf(r) === undefined && lineGift(questFactsOf(r)) === undefined

/** The step's words as the gift's says: a hail is no say, the last is what got it. */
function saysOf(say: string | undefined): { said: string; after: string[] } {
  const parts = (say ?? '')
    .split(';')
    .map((p) => p.trim())
    .filter((p) => p !== '' && !/^hail\b/i.test(p))
  return { said: parts.at(-1) ?? '', after: parts.slice(0, -1) }
}

/** The one gift for the row's name, none for no step or two. */
export function questGiftFor(name: string, index: QuestGiftIndex): QuestGift | undefined {
  const gifts = index.get(questCountKey(name)) ?? []
  return gifts.length === 1 ? gifts[0] : undefined
}

/** The quest gift as the rows carry a giver (`npcGift`, by `quest`). */
export function questNpcGift(g: QuestGift): NpcGift {
  return { npc: g.npc, ...(g.zone === undefined ? {} : { zone: g.zone }), ...saysOf(g.say), at: '', by: 'quest', quest: g.quest }
}

/** The row's facts with the quest in them (`|relatedquests`, the details' "Quest:" line). */
function withQuest(f: ItemQuestFacts | undefined, quest: string): ItemQuestFacts {
  const quests = f?.quests ?? []
  return { ...f, quests: quests.includes(quest) ? quests : [...quests, quest] }
}

/** The rows with each sourceless item's quest giver (`npcGift`) and quest; the same array when none gains one. */
export function withQuestGifts(rows: readonly GapRow[], index: QuestGiftIndex | undefined): GapRow[] {
  if (index === undefined || index.size === 0) return rows as GapRow[]
  let changed = false
  const out = rows.map((r) => {
    const g = wantsGiver(r) ? questGiftFor(r.name, index) : undefined
    if (g === undefined) return r
    changed = true
    return { ...r, npcGift: questNpcGift(g), questFacts: withQuest(questFactsOf(r), g.quest) } as GapRow
  })
  return changed ? out : (rows as GapRow[])
}
