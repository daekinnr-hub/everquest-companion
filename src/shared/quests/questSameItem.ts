// shared/quests/questSameItem.ts — two or more steps getting the SAME item: side by side, never one before the other
// (owner, 2026-12-08, Monk Epic Quest: "why do i need to kill [an iksar betrayer, Chardok, loot A Metal Pipe] before i can
// kill [a drolvarg pawbuster, Karnor's Castle, loot A Metal Pipe]?"; the page: "Turn in the two pipes and Robe of the
// Lost Circle to Brother Balatin"). The step tree (questStepTree.ts) asks these rules which steps a consumer takes an
// item from and how many each gives; the graph (questGraph.ts `shareSameItem`) shares one held count between them. Pure.

import type { QuestItemNeed, QuestStep } from './types'

const lower = (s: string): string => s.toLowerCase()

const itemsOf = (s: QuestStep): string[] =>
  [...(s.receives ?? []), ...(s.gives ?? []).map((g) => g.item), ...(s.needs ?? []).map((g) => g.item)].map(lower)

/** "in the X", "into your X": the words naming X as what a step combines in. */
const INTO = ['in ', 'into '].flatMap((w) => ['', 'the ', 'a ', 'an ', 'your '].map((a) => ' ' + w + a))

/** What a step takes in: what it hands over or needs, and the container it combines in when it gets that container back
 *  filled ("Put these coins in the Tin Box, combine it": the Tin Box from Buford goes in, the full Tin Box comes out). */
export function questStepTakesIn(s: QuestStep): string[] {
  const text = ' ' + lower(s.text)
  return [
    ...[...(s.gives ?? []), ...(s.needs ?? [])].map((g) => lower(g.item)),
    ...(s.container === undefined ? [] : [lower(s.container)]),
    ...(s.receives ?? []).map(lower).filter((r) => INTO.some((w) => text.includes(w + r)))
  ]
}

/** The container a combine is done in when the step also lists it among its needs ("Combine both hilts and both blades
 *  in Red Scabbard", or its `container`), lower-cased: the combine uses it and gives it back. */
export function questCombineContainer(s: QuestStep): string | undefined {
  if (s.kind !== 'craft') return undefined
  const needs = (s.needs ?? []).map((g) => lower(g.item))
  if (s.container !== undefined && needs.includes(lower(s.container))) return lower(s.container)
  // the whole name: "in the Box" is not "in the B"
  const text = ' ' + lower(s.text).replace(/[.,;:!?()]/g, ' ') + ' '
  return needs.find((x) => INTO.some((w) => text.includes(w + x + ' ')))
}

/**
 * A combine in the container an earlier combine of the page already used, with no step handing it over between: the
 * same container again, not a new copy (Warrior Epic Quest, delta 2026-12-10: three combines in the one Red Scabbard
 * read "Red Scabbard x3" and tripled the whole Red Scabbard chain, Tiny Lute 0/3). The first combine's edge stands. Not
 * when that combine made the container into its result (Enchanter Epic: "... in an Enchanters Sack" makes "Sack for
 * Polzin"), or a step between hands it over or gets a fresh one.
 */
export function questContainerKept(steps: readonly QuestStep[], item: string, consumer: QuestStep): boolean {
  return questCombineContainer(consumer) === lower(item) && questContainerBack(steps, item, consumer) !== undefined
}

/**
 * The combine that last used X as its container before `consumer` and gave it back: X's copy is the one that came out
 * of it. A combine after it takes no new copy (`questContainerKept`); any other step taking X after it takes that same
 * copy, so the combine only lent it (`questContainerLent`) and that step waits on the combine (Shaman Epic Quest:
 * "Combine the 6 pages in the booklet", then "Give the completed booklet to the Spirit Sentinel" read booklet x2 and
 * doubled the pelt hand-in that gives it and the chain under it). Undefined when that combine made the container into
 * its result (Enchanter Epic: "... in an Enchanters Sack" makes "Sack for Polzin"), or a step between hands X over or
 * gets a fresh one.
 */
export function questContainerBack(steps: readonly QuestStep[], item: string, consumer: QuestStep): QuestStep | undefined {
  const x = lower(item)
  const before = steps.filter((s) => s !== consumer && s.order < consumer.order)
  const used = before.filter((s) => questCombineContainer(s) === x).at(-1)
  if (used === undefined) return undefined
  // that combine made the container into its result ("... in an Enchanters Sack" makes "Sack for Polzin"): used up
  const head = x.split(' ').at(-1) ?? x
  if (used.receives?.some((r) => lower(r).split(/\s+/).includes(head)) === true) return undefined
  // a step between handing it over or getting a fresh one: that combine used it up (Enchanter Epic: a new Enchanters
  // Sack from each NPC, each combined into that NPC's sack)
  const moved = (s: QuestStep): boolean => !!s.gives?.some((g) => lower(g.item) === x) || !!s.receives?.some((r) => lower(r) === x)
  return before.some((s) => s.order > used.order && moved(s)) ? undefined : used
}

/** `combine` is done in X and a later step other than a combine in X takes X out of it (`questContainerBack`): the
 *  combine borrows X (an order, no copy of its own); the copy is that later step's (Ranger Epic: the Shiny Tin Bowl the
 *  Hardened Mixture is combined in is then given to Jaeil the Wretched; Shaman Epic: the booklet). */
export function questContainerLent(steps: readonly QuestStep[], item: string, combine: QuestStep): boolean {
  const x = lower(item)
  if (questCombineContainer(combine) !== x) return false
  const takes = (t: QuestStep): boolean => [...(t.gives ?? []), ...(t.needs ?? [])].some((g) => lower(g.item) === x)
  return steps.some((t) => t !== combine && t.order > combine.order && takes(t) && !questContainerKept(steps, item, t) && questContainerBack(steps, item, t) === combine)
}

/** A talk or a trip that needs X on you, which a later step then takes: the same copy, so this one takes none (Princess
 *  Lenya's room key opens the door to Tearon Bleanix and is handed to him at the end). */
function onlyCarried(steps: readonly QuestStep[], item: string, s: QuestStep): boolean {
  if ((s.kind !== 'talk' && s.kind !== 'travel') || (s.gives?.length ?? 0) > 0 || (s.receives?.length ?? 0) > 0) return false
  return steps.some((t) => t.order > s.order && [...(t.gives ?? []), ...(t.needs ?? [])].some((g) => lower(g.item) === lower(item)))
}

/** How many of need `g` step `s` takes as its own: none when it only borrows a container (`questContainerLent`) or only
 *  carries the item (`onlyCarried`). */
export function questNeedCount(steps: readonly QuestStep[], g: QuestItemNeed, s: QuestStep): number {
  return questContainerLent(steps, g.item, s) || onlyCarried(steps, g.item, s) ? 0 : (g.count ?? 1)
}

/** A step's needs it does not also hand over (`given`, lower-cased), less a container an earlier combine already used:
 *  the same one again, never used up, so no new copy (owner 2026-12-10, Warrior Epic's one Red Scabbard). */
export function questNewNeeds(steps: readonly QuestStep[], s: QuestStep, given: ReadonlySet<string>): QuestItemNeed[] {
  return (s.needs ?? []).filter((g) => !given.has(lower(g.item)) && !questContainerKept(steps, g.item, s))
}

/**
 * Two steps belong in one chain: the same NPC, or an item one names that the other names too. An item both only GET
 * links nothing: they are two sources of it, side by side (the two Metal Pipes).
 */
export function questStepsLinked(a: QuestStep, b: QuestStep): boolean {
  if (a.npc && b.npc && lower(a.npc) === lower(b.npc)) return true
  const mine = new Set(itemsOf(a))
  const taken = new Set([...questStepTakesIn(a), ...questStepTakesIn(b)])
  const both = new Set((a.receives ?? []).map(lower).filter((r) => (b.receives ?? []).some((x) => lower(x) === r)))
  return itemsOf(b).some((i) => mine.has(i) && (taken.has(i) || !both.has(i)))
}

/** A step the page words as another way to the same item ("Or kill Vin Moltor", "Alternate: kill Tektite", "(alternative
 *  to the Kane talk)", "Hard way: ...", "If not done already, buy the Pick"), or marks optional: one more source of one
 *  copy, never a copy. */
const OTHER_WAY = /^\s*(?:\(?optional\)?\s*)?(?:or\b|alternat|instead\b|(?:easy|hard) way\b|if not (?:done )?already\b)|\balternative to\b|\bOR option\b|\binstead of\b/i
/** The page's words alone make the step another way ("OR Kill Kazen Fecae"); an optional mark alone does not. */
export const questWordedOtherWay = (text: string): boolean => OTHER_WAY.test(text)
/** A line that only says a step over ("If not done already, buy the Pick"): no choice between two things to do. */
export const questSecondReminder = (text: string): boolean => /^\W*if not (?:done )?already\b/i.test(text)
const otherWay = (s: QuestStep): boolean => s.optional === true || questWordedOtherWay(s.text)

/** A hand-in's words asking for several of a thing ("Turn in the two pipes", "Return both Human Scalps", "Give 4x
 *  Dull Pearl Necklace", "Combine the 10 coins"); a coin amount is no count of an item. */
const COPIES = /\b(?:both|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\b|\b(?:[2-9]|1\d|20)\s*x\b|\bx\s*(?:[2-9]|1\d|20)\b|\b(?:[2-9]|1\d|20)\s+(?!(?:gold|platinum|silver|copper|pp|gp|sp|cp)\b)[a-z]/i

/** A step worded as giving ONE of several copies ("for the fourth Raw Short Sword 4", "the eighth Vial of Shadow",
 *  "another Iksar Left Hand", "a second A Froglok Head"): never the one that gets the rest of a stated count. */
const ONE_COPY = /\b(?:another|a second|the (?:second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|last))\b/i

/** The steps (drawn ones only: `drawn`) that get X before the consumer, after any earlier step last took X in, in page
 *  order. */
export function questMadeSince(steps: readonly QuestStep[], item: string, consumer: QuestStep, drawn: (s: QuestStep) => boolean): QuestStep[] {
  const x = lower(item)
  const before = steps.filter((s) => s !== consumer && s.order < consumer.order)
  const tookAt = before.filter((s) => questStepTakesIn(s).includes(x)).at(-1)?.order ?? -Infinity
  return before.filter((s) => s.order > tookAt && !!s.receives?.some((r) => lower(r) === x) && drawn(s))
}

/**
 * How many of X a consumer takes from each of two or more steps getting it (`made`, from `questMadeSince`), in their
 * order. When the consumer asks for several (`COPIES`, or a stated count of 2 or more) each is one copy, and the copies
 * the count has beyond them go to the last step not worded as one copy (`ONE_COPY`; Weapons Delivery: "Loot Raw Short
 * Sword 4" x3, "Kill the orc weaponsmith ... for the fourth" x1), else to the last (Brother Balatin: "the two pipes",
 * one from each kill); otherwise they are other ways
 * to the one copy, as is a step worded as one (`otherWay`): 0 (Frostbite's Fish: three ways to one Koalindl Fish).
 */
export function questSameItemCounts(made: readonly QuestStep[], consumer: QuestStep, n: number): number[] {
  const ways = made.filter((p) => !otherWay(p))
  const main = ways.length > 0 ? ways : made.slice(-1)
  const copies = n > 1 || COPIES.test(consumer.text)
  const last = main[main.length - 1]
  const rest = main.filter((p) => !ONE_COPY.test(p.text)).at(-1) ?? last
  return made.map((p) => {
    if (!main.includes(p)) return 0
    if (!copies) return p === last ? n : 0
    return p === rest ? Math.max(1, n - (main.length - 1)) : 1
  })
}

/**
 * An obtain line ("Chilled Tundra Root from Everfrost", needs X) followed by steps that need X (the combine) is ONE X,
 * not two (owner 2026-12-11, Ranger Epic: four foraged items, then "combine all four"; a single step's count is its
 * own, two hand-ins of X are two asks). What the later steps (`drawn` ones, not another way, not optional) take in, added
 * up until a step gets X again or the next obtain line of X; those of the obtain line's part when it has any.
 * The caller adds only what the obtain line asks beyond it. A count a later step multiplies down a chain (Gnoll Fur's
 * 4 x 4 x 4 patches) is the graph's, not this sum.
 */
export function questLaterNeed(steps: readonly QuestStep[], s: QuestStep, item: string, drawn: (t: QuestStep) => boolean): number {
  const x = lower(item)
  const later = steps.filter((t) => t.order > s.order)
  const stop = later.findIndex((t) => !!t.receives?.some((r) => lower(r) === x) || (!drawn(t) && !!t.needs?.some((n) => lower(n.item) === x)))
  const window = (stop < 0 ? later : later.slice(0, stop)).filter((t) => drawn(t) && t.optional !== true && !questWordedOtherWay(t.text) && !!t.needs?.some((n) => lower(n.item) === x))
  const mine = window.filter((t) => t.part === s.part)
  return (mine.length > 0 ? mine : window).reduce((sum, t) => sum + (t.needs ?? []).filter((n) => lower(n.item) === x).reduce((a, n) => a + questNeedCount(steps, n, t), 0), 0)
}

/**
 * As many hand-ins or combines in a row each take X as there are steps getting it before them, and nothing gets X in
 * between: each takes the copy of the step in its place (The Emissary: a troll slayer's necklace, then the Captain's,
 * each its own hand-in to Emissary Glib; 2026-12-16, the plan asked for one and the player would have sold the other;
 * Trueshot Longbow's two spools of Dwarven Wire, one for each combine). Undefined for any other shape: one step's X
 * handed over again (questCameBack.ts), and steps worded as another way are ways to one copy (`questSameItemCounts`).
 */
export function questCopyTaken(steps: readonly QuestStep[], item: string, consumer: QuestStep, drawn: (s: QuestStep) => boolean): QuestStep | undefined {
  const x = lower(item)
  const takes = (s: QuestStep): QuestItemNeed[] => [...(s.gives ?? []), ...(s.kind === 'craft' && questCombineContainer(s) !== x ? (s.needs ?? []) : [])]
  const gives = (s: QuestStep): boolean => drawn(s) && !otherWay(s) && takes(s).some((g) => lower(g.item) === x)
  const gets = (s: QuestStep): boolean => !gives(s) && !!s.receives?.some((r) => lower(r) === x)
  if (!gives(consumer)) return undefined
  const last = steps.filter((s) => gets(s) && s.order < consumer.order).at(-1)
  if (last === undefined) return undefined
  const before = steps.filter((s) => s.order <= last.order)
  const took = before.filter(gives).at(-1)?.order ?? -Infinity
  const made = before.filter((s) => gets(s) && s.order > took && drawn(s) && !otherWay(s))
  const after = steps.filter((s) => s.order > last.order)
  const next = after.find(gets)?.order ?? Infinity
  const takers = after.filter((s) => gives(s) && s.order < next)
  if (made.length < 2 || made.length !== takers.length || takers.some((t) => asksSeveral(t, x))) return undefined
  return made[takers.indexOf(consumer)]
}

/** One hand-in asks for two or more of X, or gives X back. */
const asksSeveral = (t: QuestStep, x: string): boolean =>
  COPIES.test(t.text) || !!t.receives?.some((r) => lower(r) === x) || [...(t.gives ?? []), ...(t.needs ?? [])].some((g) => lower(g.item) === x && (g.count ?? 1) > 1)

/** A step's hand-ins with an item named twice as one entry of the summed count ("gives: Totem, Totem" is two Totems). */
export function questMergedGives(gives: readonly QuestItemNeed[] | undefined): QuestItemNeed[] {
  const out: QuestItemNeed[] = []
  for (const g of gives ?? []) {
    const at = out.findIndex((o) => lower(o.item) === lower(g.item))
    if (at < 0) out.push(g)
    else out[at] = { ...out[at], count: (out[at].count ?? 1) + (g.count ?? 1) }
  }
  return out
}
