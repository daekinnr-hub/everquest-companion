// shared/quests/questNpcQualifier.ts — TWO NPCS OF ONE NAME, TOLD APART BY THE WORD THE PAGE PUTS BEFORE IT (owner,
// 2026-12-17, Monk Epic Quest: the step card said "To: Kaiaren" on the hand-in to MAD Kaiaren at the ruins, with the
// lake hut's spot of SANE Kaiaren; the page links both [[Kaiaren]] and tells them apart only by "mad" and "sane"). When
// the steps of one quest to one NPC write different lower-case words right before the NPC's name ("to mad Kaiaren", "to
// sane Kaiaren"), each step's word is said with the name on its card: "To: mad Kaiaren". Function words (to, the, kill,
// give ...) are no qualifier. Measured on the pack of 2026-12-17: one quest of 917 has such a pair (Monk Epic Quest). Pure.

import type { QuestDetailIndex, QuestStep } from './types'

/** Words that come before an NPC's name without saying which one it is. */
const NOT_QUALIFIERS = new Set(
  (
    'a an the to of at in on by for from with into near over out up down back and or then as it its this that who whom ' +
    'is his her him them their you named called find kill slay defeat fight camp loot give gives hand hands turn bring ' +
    'return hail talk talks speak say ask tell go see visit approach locate meet show until spawn spawns where when will'
  ).split(' ')
)

const escaped = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** The lower-case word a step's line puts right before its NPC's name, when it can be a qualifier. */
function wordBefore(s: QuestStep): string | undefined {
  if (s.npc === undefined) return undefined
  const m = new RegExp(`(?:^|[^A-Za-z'])([a-z][a-z']*)\\s+${escaped(s.npc)}(?![A-Za-z])`).exec(s.text)
  const w = m?.[1]
  return w === undefined || NOT_QUALIFIERS.has(w) ? undefined : w
}

/** "mad" for the step `id` of `page` when its quest's steps to the same NPC put two or more different words before the
 *  name; undefined otherwise. */
export function questNpcQualifier(details: QuestDetailIndex | undefined, page: string, id: string): string | undefined {
  const steps = details?.[page]?.steps ?? []
  const s = steps.find((x) => x.id === id)
  if (s?.npc === undefined) return undefined
  const own = wordBefore(s)
  if (own === undefined) return undefined
  const words = new Set(steps.filter((x) => x.npc === s.npc).flatMap((x) => wordBefore(x) ?? []))
  return words.size >= 2 ? own : undefined
}
