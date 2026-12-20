// shared/quests/questOneOf.ts - a run of kills of which ONE is asked: "Begin quest by talking to a lesser spirit after
// killing one of the mobs in RM, OoT, BBM, or FoB" (the Shaman Epic Quest's Capt Surestout, Blinde the Cutpurse, Peg Leg
// and an iksar manslayer, each of which brings the lesser spirit; owner 2026-12-16, with one of them dead at his feet: "why
// isn't this in the quest steps"). They are ways to one thing, never optional steps and never four things to do: the step
// that says it waits on one, and questOtherWays.ts draws one, the others on its box. Pure.

import { addEdge, type TNode } from './questTemplate'
import type { QuestStep } from './types'

const ONE_OF = /\bafter killing (?:any )?one of\b/i

const bareKill = (s: QuestStep): boolean => s.kind === 'kill' && s.npc !== undefined && !s.receives?.length && !s.gives?.length

/** Each step whose line asks one of the kills right before it, with those kills. */
export function questOneOfRuns(steps: readonly QuestStep[]): { next: QuestStep; kills: QuestStep[] }[] {
  return steps.flatMap((next, i) => {
    if (!ONE_OF.test(next.text)) return []
    let from = i
    while (from > 0 && bareKill(steps[from - 1])) from--
    return i - from < 2 ? [] : [{ next, kills: steps.slice(from, i) }]
  })
}

/** Hangs each run under its step: the first kill is the one asked, the others ways to it. `placed`: they need no place of
 *  their own any more. */
export function questLinkOneOf(steps: readonly QuestStep[], nodes: ReadonlyMap<string, TNode>, placed: Set<string>): void {
  for (const { next, kills } of questOneOfRuns(steps)) {
    const to = nodes.get(next.id)
    const from = kills.flatMap((k) => nodes.get(k.id) ?? [])
    if (to === undefined || from.length !== kills.length) continue
    from.forEach((k, i) => {
      k.oneOf = next.id
      k.optional = undefined
      addEdge(to, k, i === 0 ? 1 : 0, false)
    })
    for (const k of kills) placed.add(k.id)
  }
}
