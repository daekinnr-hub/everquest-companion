/**
 * Counts the page states that no field of the FINAL details carries (2026-12-16: the Quests tab must never tell a player
 * to keep too few of an item, because they sell the rest). Run on the final steps, whoever read them, after any override;
 * the review's corpus builds without it, so it moves no `rulesHash`. A stated count always stands: only an entry with no
 * count takes one. Each rule with the page it came from:
 *
 *   a. the step's own words: "Give the four Crows Special Brew to Gharin", "Combine four Tattooed Sarnak Heads in the Lake
 *      Garrison Pack" (a reader's count the validator dropped, or a line the parser read without one); a step taking one
 *      thing may say its last word alone: "Return the 4 combined teeth", "Combine the six skulls in the skull chest";
 *   b. the line that gets it: "Collect four Fresh Chunk of Wooly Rhino", then the one hand-in that takes it and says none;
 *   c. the page's words on getting it: "Keep killing until you have collected the six Tiny Glowing Skulls"; "a 4-slot
 *      Charred Bone Box. Fill it with Charred Bone Shards"; "find four javelins, two from a froglok bounder";
 *   d. a page with no steps and no hand-in line: "For turning in 2 x regular Bulthar Trunk", its required items as the
 *      hand-ins, counted;
 *   e. a combine read with only what comes out: "Fill the container with 4 Crystallized Sulfur and combine ...";
 *   f. a thing to have along that no step names: "You'll need your Key to Charasis ... You'll also need a Leatherfoot
 *      Raider Skullcap ready to click", on the step whose item the page names next (`QuestStep.carry`).
 */
import { questStatedCount, questCountOf, questNamePattern, QUEST_COUNT_WORD } from '../../src/shared/quests/questStatedCount'
import { questCombineContainer, questWordedOtherWay } from '../../src/shared/quests/questSameItem'
import type { QuestDetail, QuestItemNeed, QuestStep } from '../../src/shared/quests/types'

const lower = (s: string): string => s.toLowerCase()

/** The line tells of handing over or combining; "2x sapphire - Bought" on a hand-in is another line's count. */
const ACT = /\b(?:give|hand|turn|return|bring|take|trade|deliver|combine|fill|put|place|make|craft|brew|bake|forge|sew|tailor|smith)\w*\b/i

const plain = (wikitext: string): string =>
  wikitext
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/'{2,}/g, '')
    .replace(/<[^>]+>/g, ' ')

const isTaker = (s: QuestStep): boolean => s.kind === 'craft' || (s.gives?.length ?? 0) > 0
const takesOf = (s: QuestStep): QuestItemNeed[] => [...(s.gives ?? []), ...(s.needs ?? [])]

/** What a step takes beside the container it combines in. */
function contents(s: QuestStep): QuestItemNeed[] {
  const box = questCombineContainer(s)
  const inBox = (item: string): boolean => lower(item) === box || new RegExp(`\\b(?:in|into) (?:the|your|an?) ${questNamePattern(item)}`, 'i').test(s.text)
  return takesOf(s).filter((g) => !inBox(g.item))
}

/** Rule a for a step that takes one thing: the item's last word alone, several of it ("the 4 combined teeth"). A number
 *  inside an item's own name ("Box with Two Heads", "Four Sarnak Heads") is no count of it. */
function saidByLastWord(s: QuestStep, item: string): number | undefined {
  const inside = contents(s)
  if (inside.length !== 1 || lower(inside[0].item) !== lower(item)) return undefined
  const word = item.replace(/\s*\([^)]*\)$/, '').split(' ').at(-1) ?? ''
  if (word.length < 4) return undefined
  const text = [...(s.receives ?? []), item].reduce((t, r) => t.replace(new RegExp(questNamePattern(r), 'gi'), ' '), s.text)
  const several = /tooth$/i.test(word) ? 'teeth' : `${questNamePattern(word).replace(/\(\?:e\?s\)\?$/, '')}e?s`
  const m = new RegExp(`(?<![\\w.,/+#-])(${QUEST_COUNT_WORD})\\s+(?:(?!platinum|gold|silver|copper)[a-z-]+ )?${several}(?!\\w)`, 'i').exec(text)
  return m === null ? undefined : questCountOf(m[1])
}

function ownWords(s: QuestStep, g: QuestItemNeed): number | undefined {
  if (!isTaker(s)) return questStatedCount(s.text, g.item)
  return ACT.test(s.text) ? (questStatedCount(s.text, g.item) ?? saidByLastWord(s, g.item)) : undefined
}

/** A step's entries with the counts `say` finds for those that state none. */
function counted(s: QuestStep, say: (g: QuestItemNeed) => number | undefined): QuestStep {
  const fill = (list: readonly QuestItemNeed[] | undefined): QuestItemNeed[] | undefined =>
    list?.map((g) => {
      const n = g.count === undefined ? say(g) : undefined
      return n === undefined || n < 2 ? g : { ...g, count: n }
    })
  const [gives, needs] = [fill(s.gives), fill(s.needs)]
  const moved = [gives, needs].some((l, i) => l?.some((g, j) => g !== (i === 0 ? s.gives : s.needs)?.[j]) === true)
  return moved ? { ...s, ...(gives === undefined ? {} : { gives }), ...(needs === undefined ? {} : { needs }) } : s
}

/** Rule b: the count a line that gets the item says ("Loot 4 X", needs X x4). */
function gotCount(steps: readonly QuestStep[], item: string): number | undefined {
  const is = (i: string): boolean => lower(i) === lower(item)
  const said = steps.filter((s) => !isTaker(s)).flatMap((s) => [...(s.needs ?? []).filter((g) => is(g.item)).map((g) => g.count), ...((s.receives ?? []).some(is) && s.kind !== 'talk' ? [questStatedCount(s.text, item)] : [])])
  const counts = said.filter((n): n is number => n !== undefined)
  return counts.length === 1 ? counts[0] : undefined
}

const GUESS = /\b(?:about|around|roughly|per hour|receive[sd]?)\b|~/i

/** Rule c: a sentence of the page that tells the player to get N of the item, or an N-slot box to fill with it. */
function toGet(page: string, item: string): number | undefined {
  const link = `\\[\\[(?:[^\\]|]*\\|)?${questNamePattern(item)}\\s*(?:\\|[^\\]]*)?\\]\\]`
  for (const m of page.matchAll(new RegExp(`[^.\\n]*\\b(?:collect(?:ed)?|obtain(?:ed)?|gather(?:ed)?|loot(?:ed)?)\\b[^.\\n]*?(?<![\\w.,/+#-])(${QUEST_COUNT_WORD})\\s*x?\\s*${link}`, 'gi'))) if (!GUESS.test(m[0])) return questCountOf(m[1])
  const slots = new RegExp(`\\b(${QUEST_COUNT_WORD})[- ]slot \\[\\[[^\\]]+\\]\\]\\.?\\s+Fill it with ${link}`, 'i').exec(page)
  return slots === null ? undefined : questCountOf(slots[1])
}

/** Rule c for a step that names no count of its item: "two from [[a froglok bounder]]", whose kill gives the javelin. */
function fromMob(steps: readonly QuestStep[], page: string, item: string): number | undefined {
  const from = steps.filter((s) => s.npc !== undefined && (s.kind === 'kill' || s.kind === 'loot') && (s.receives ?? []).some((r) => lower(r) === lower(item)))
  if (from.length !== 1) return undefined
  const m = new RegExp(`\\b(${QUEST_COUNT_WORD}) from (?:the )?\\[\\[(?:an? |the )?${questNamePattern(from[0].npc ?? '')}\\s*(?:\\||\\]\\])`, 'i').exec(page)
  return m === null ? undefined : questCountOf(m[1])
}

/** The hand-in or combine that is the only one of the quest taking the item. */
const onlyTaker = (steps: readonly QuestStep[], s: QuestStep, item: string): boolean => {
  const takers = steps.filter((t) => (isTaker(t) || t.kind === 'kill') && takesOf(t).some((g) => lower(g.item) === lower(item)))
  return takers.length === 1 && takers[0] === s && !questWordedOtherWay(s.text)
}

/** Rule e: a combine whose line names what goes in, read with only what comes out ("Fill the container with 4 Crystallized
 *  Sulfur and combine to make a Bag of Sulfur"): the quest's items it names with a count are its needs. */
function filledWith(s: QuestStep, required: readonly string[]): QuestStep {
  if (takesOf(s).length > 0 || (s.receives?.length ?? 0) === 0 || !/\b(?:combine|fill)\b/i.test(s.text)) return s
  const made = new Set((s.receives ?? []).map(lower))
  const needs = required.flatMap((item): QuestItemNeed[] => {
    const count = made.has(lower(item)) ? undefined : questStatedCount(s.text, item)
    return count === undefined ? [] : [{ count, item }]
  })
  return needs.length === 0 ? s : { ...s, needs }
}

function countedSteps(steps: readonly QuestStep[], page: string, required: readonly string[]): QuestStep[] {
  const own = steps.map((s) => counted(filledWith(s, required), (g) => ownWords(s, g)))
  return own.map((s) => counted(s, (g) => (onlyTaker(own, s, g.item) ? (gotCount(own, g.item) ?? toGet(page, g.item) ?? fromMob(own, page, g.item)) : undefined)))
}

/** Rule f: the items the page says "you'll need" and no step names, each on the step the page goes on to. */
function withCarried(steps: QuestStep[], page: string, required: readonly string[]): QuestStep[] {
  const said = (item: string): boolean => steps.some((s) => lower(s.text).includes(lower(item)) || lower(s.container ?? '') === lower(item) || [...takesOf(s).map((g) => g.item), ...(s.receives ?? [])].some((i) => lower(i) === lower(item)))
  const carried = new Map<QuestStep, string[]>()
  for (const item of required) {
    const m = said(item) ? null : new RegExp(`\\byou(?:'ll| will)? (?:also )?need (?:your |an? |the )?(?:\\[\\[|\\{\\{:)${questNamePattern(item)}(?:\\||\\]\\]|\\}\\})`, 'i').exec(page)
    if (m === null) continue
    const links = [...page.slice(m.index + m[0].length).split(/\n==/)[0].matchAll(/(?:\[\[|\{\{:)([^\]|}]+)/g)].map((x) => lower(x[1].trim()))
    const step = links.filter((l) => l !== lower(item)).flatMap((l) => steps.find((s) => lower(s.text).includes(l) && required.some((r) => lower(r) === l)) ?? [])[0] as QuestStep | undefined
    if (step !== undefined) carried.set(step, [...(carried.get(step) ?? []), item])
  }
  return carried.size === 0 ? steps : steps.map((s) => (carried.has(s) ? { ...s, carry: carried.get(s) } : s))
}

/** Rule d: the count a page with no steps says with an item it links. */
function listedCount(page: string, item: string): number | undefined {
  const m = new RegExp(`(?<![\\w.,/+#-])(${QUEST_COUNT_WORD})\\s*x?\\s*(?:regular |special )?(?:\\[\\[|\\{\\{:)${questNamePattern(item)}\\s*(?:\\||\\]\\]|\\}\\})`, 'i').exec(page)
  return m === null ? undefined : questCountOf(m[1])
}

/** The detail with the page's counts on its steps, or on its required items when it has no steps. `required`: the
 *  catalog's items of the quest. */
export function withStatedCounts(d: QuestDetail, wikitext: string, required: readonly string[]): QuestDetail {
  const page = plain(wikitext)
  if ((d.steps?.length ?? 0) > 0) {
    const steps = withCarried(countedSteps(d.steps ?? [], page, required), page, required)
    return steps.every((s, i) => s === d.steps?.[i]) ? d : { ...d, steps }
  }
  if (d.handIns !== undefined) return d
  const mentioned = new Set((d.mentioned ?? []).map(lower))
  const handIns = required.filter((i) => !mentioned.has(lower(i))).map((item): QuestItemNeed => {
    const count = listedCount(page, item)
    return count === undefined || count < 2 ? { item } : { count, item }
  })
  return handIns.some((g) => g.count !== undefined) ? { ...d, handIns } : d
}
