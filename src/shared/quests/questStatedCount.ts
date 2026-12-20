// shared/quests/questStatedCount.ts - how many of an item a line says, in its own words ("Loot four Yakman Parts",
// "Melatite x2"), 2026-12-16. Pure. The pack build reads it into the steps' counts (scripts/sources/questStatedCount.ts)
// and the step tree onto a step that only gets an item (questStepTree.ts `chainLoose`), which holds no count of its own.

const WORDS: Readonly<Record<string, number>> = { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 }
export const QUEST_COUNT_WORD = `\\d{1,3}|${Object.keys(WORDS).join('|')}`

const escaped = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** A name as a pattern: its quote marks in any spelling, one or several of it ("Krup Warrior Guards", "Teeth" of a Tooth). */
export function questNamePattern(name: string): string {
  const bare = name.replace(/^(?:an?|the) /i, '')
  const stem = escaped(bare.replace(/s$/i, '')).replace(/['`’]/g, "['`’]")
  return /tooth$/i.test(bare) ? stem.replace(/tooth$/i, 't(?:oo|ee)th') : `${stem}(?:e?s)?`
}

export const questCountOf = (word: string): number => WORDS[word.toLowerCase()] ?? Number(word)

/** The count the line says right before the item's whole name, or right after it as "x2"; undefined when it says none. A
 *  number that is part of a longer name or figure ("+4", "2.5", "#3") is none. */
export function questStatedCount(text: string, item: string): number | undefined {
  const name = questNamePattern(item)
  const before = new RegExp(`(?<![\\w.,/+#-])(${QUEST_COUNT_WORD})\\s*(?:x\\s+|x(?=\\S)|of (?:the |these )?)?\\s*${name}(?![\\w'\`’])`, 'i').exec(text)
  const after = new RegExp(`(?<!\\w)${name}\\s*[x×]\\s*(\\d{1,3})\\b`, 'i').exec(text)
  const said = before ?? after
  return said === null ? undefined : questCountOf(said[1])
}

/** How many a step that only gets an item gets of it, by its own words ("Melatite x2"); 1 for any other step. */
export function questGotCount(t: { kind: string; item?: string; text?: string }): number {
  if ((t.kind !== 'item' && t.kind !== 'kill') || t.item === undefined || t.item === '' || t.text === undefined) return 1
  return Math.max(1, questStatedCount(t.text, t.item) ?? 1)
}
