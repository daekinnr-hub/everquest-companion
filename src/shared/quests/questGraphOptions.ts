// shared/quests/questGraphOptions.ts - a page that is a list of options (`QuestDetail.options`, owner 2026-12-11: Bard
// Lambent Gems, Lambent Armor Quests): an input shared by several options is asked the most one option asks, not
// their sum (questGraphNeeds.ts asks it). Pure.

import type { QuestGraphInput, QuestGraphNode } from './questGraphTypes'

/** The one option root each node under a list of options belongs to (a node reached from two roots belongs to none). */
export function optionOwners(optionRoots: ReadonlySet<string>, byKey: ReadonlyMap<string, QuestGraphNode>): Map<string, string | null> {
  const owner = new Map<string, string | null>()
  for (const root of optionRoots) {
    const seen = new Set<string>()
    const walk = (key: string): void => {
      if (seen.has(key)) return
      seen.add(key)
      owner.set(key, owner.has(key) && owner.get(key) !== root ? null : root)
      for (const kid of byKey.get(key)?.kids ?? []) walk(kid)
    }
    walk(root)
  }
  return owner
}

/** A node asked by steps of two or more options: the most any one option asks, else undefined (its parents' sum). `asks`:
 *  what it is asked through one parent. */
export function optionAsked(n: Pick<QuestGraphNode, 'parents'>, owner: ReadonlyMap<string, string | null>, asks: (parent: string) => number): number | undefined {
  if (n.parents.length < 2) return undefined
  const per = new Map<string, number>()
  for (const p of n.parents) {
    const o = owner.get(p)
    if (o === undefined || o === null) return undefined
    per.set(o, (per.get(o) ?? 0) + asks(p))
  }
  return per.size > 1 ? Math.max(...per.values()) : undefined
}

/** The quests in view whose page is a list of options (`QuestDetail.options`) and that have roots. */
export function optionQuests(input: QuestGraphInput, rootKeys: Record<string, string[]>): string[] {
  return input.quests.filter((q) => input.details[q.page]?.options === true && rootKeys[q.page] !== undefined).map((q) => q.page)
}
