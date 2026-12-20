// shared/quests/questShortcut.ts - the quicker way a page offers beside a written run of steps (owner 2026-12-16, the Monk
// Epic). Pure; questStepTree.ts adds the step before it builds the tree.
//
// "Kill Brother Zephyl or Brother Qwinn and loot Robe of the Lost Circle OR perform the following sub-quest." heads the
// steps that make the robe, so the parser keeps it as their part's name and no step said it. It is a step of its own:
// the kill, beside the step making the robe, worded "Or kill ...". It is another way to one copy (`optional`: an edge of
// 0, questSameItem.ts), so nothing waits on it, and the robe held reads both it and the written steps under the robe
// done. Its id is the part's first step's with `~or`, so no step id of the page moves; its node is never keyed by the
// item, which stays the key of the step that makes it.

import { questWordedOtherWay } from './questSameItem'
import type { QuestStep } from './types'

/** "Kill A or B and loot X OR perform the following ...": whom to kill, what to loot. */
const SHORTCUT = /^\s*kill\s+(.+?)\s+(?:and|to|for)\s+(?:loot|get)\s+(.+?)[,;]?\s+OR\s+(?:perform|do|complete|follow)\b/

const SHORTCUT_END = '~or'
export const isShortcutId = (id: string): boolean => id.endsWith(SHORTCUT_END)

const lower = (s: string): string => s.toLowerCase()

/** The steps, each part headed by such a line with its shortcut step after the part's last one. Only when a step of that
 *  part makes the item: anything else the line says stays a part's name. The heading's kill written out as a step of its
 *  own part (the AI review of 2026-12-18, Monk Epic: "Kill Brother Zephyl and loot Robe of the Lost Circle", first of the
 *  part) is that line itself: it gives way to the shortcut, so the robe has one kill beside the written steps, never a
 *  second counted copy, and the shortcut keeps its id (a pick is stored by it). */
export function questWithShortcuts(steps: QuestStep[]): QuestStep[] {
  const out: QuestStep[] = []
  const heads = new Map<string, QuestStep[]>()
  for (const s of steps) if (s.part !== undefined && SHORTCUT.test(sentence(s.part))) heads.set(s.part, [...(heads.get(s.part) ?? []), s])
  const written = writtenKills(heads)
  for (const s of steps) {
    if (written.has(s)) continue
    out.push(s)
    const part = s.part === undefined ? undefined : heads.get(s.part)
    const way = part?.at(-1) === s ? shortcutOf(part) : undefined
    if (way !== undefined) out.push(withWrittenMarks(way, steps.filter((k) => written.has(k) && k.part === s.part)))
  }
  return out
}

/** The written kill's own note and danger ride on the shortcut that stands for it ("or Brother Qwinn, or perform the
 *  following sub-quest"): folding the step never drops what the page says on it. */
function withWrittenMarks(way: QuestStep, kills: readonly QuestStep[]): QuestStep {
  const join = (xs: (string | undefined)[]): string | undefined => {
    const said = xs.filter((x): x is string => x !== undefined && x !== '')
    return said.length > 0 ? said.join(' ') : undefined
  }
  const note = join([way.note, ...kills.map((k) => k.note)])
  const warn = join([way.warn, ...kills.map((k) => k.warn)])
  return { ...way, ...(note !== undefined ? { note } : {}), ...(warn !== undefined ? { warn } : {}) }
}

/** The steps the shortcut stands for: the heading's kills written out in their own parts (none, mostly). */
export function questShortcutFolded(steps: QuestStep[]): Set<string> {
  const heads = new Map<string, QuestStep[]>()
  for (const s of steps) if (s.part !== undefined && SHORTCUT.test(sentence(s.part))) heads.set(s.part, [...(heads.get(s.part) ?? []), s])
  return new Set([...writtenKills(heads)].map((s) => s.id))
}

/** The heading's kills written out in their parts, each part then without them; only where the rest still makes the item. */
function writtenKills(heads: Map<string, QuestStep[]>): Set<QuestStep> {
  const written = new Set<QuestStep>()
  for (const [head, part] of heads) {
    const kills = part.filter((s) => isHeadKill(head, s))
    const rest = part.filter((s) => !kills.includes(s))
    if (kills.length === 0 || rest.length === 0 || shortcutOf(rest) === undefined) continue
    for (const s of kills) written.add(s)
    heads.set(head, rest)
  }
  return written
}

/** A step that is the heading's own kill: a kill of one of the mobs it names, looting the item it names. */
function isHeadKill(head: string, s: QuestStep): boolean {
  const m = SHORTCUT.exec(sentence(head))
  if (m === null || s.kind !== 'kill' || s.npc === undefined) return false
  const whom = m[1].split(/\s+or\s+|,\s*/i).map((x) => lower(x.trim()))
  return whom.includes(lower(s.npc)) && (s.receives ?? []).some((r) => lower(r) === lower(m[2]))
}

const GETS = new Set(['get', 'loot', 'buy'])

/**
 * "Get Crushed Diamonds as a ground spawn ... or see other method below", then only steps worded as another way make them
 * ("Alternate: combine the Dread Diamond ..."): the line is the way to get them, a step giving the item, or the graph drew
 * the alternate alone and never the line (Cannibalize II (Evil), 2026-12-16).
 */
export function questGetsItself(steps: QuestStep[]): QuestStep[] {
  return steps.map((s) => {
    const item = GETS.has(s.kind) && s.needs?.length === 1 && !s.receives?.length && !s.gives?.length ? s.needs[0].item : undefined
    const others = item === undefined ? [] : steps.filter((t) => t.receives?.some((r) => lower(r) === lower(item)))
    if (item === undefined || others.length === 0 || !others.every((t) => questWordedOtherWay(t.text))) return s
    return { ...s, needs: undefined, receives: [item] }
  })
}

/** A heading's first letter is a capital; the words are matched as written past it (`OR` in capitals is the page's own). */
const sentence = (s: string): string => s.charAt(0).toLowerCase() + s.slice(1)

function shortcutOf(part: readonly QuestStep[]): QuestStep | undefined {
  const head = part[0].part ?? ''
  const m = SHORTCUT.exec(sentence(head))
  const item = part.flatMap((s) => s.receives ?? []).find((r) => lower(r) === lower(m?.[2] ?? ''))
  const npc = m?.[1].split(/\s+or\s+|,\s*/i)[0]?.trim()
  if (item === undefined || npc === undefined || npc === '') return undefined
  const last = part[part.length - 1]
  return { id: part[0].id + SHORTCUT_END, order: last.order + 0.5, part: head, kind: 'kill', optional: true, npc, receives: [item], text: head }
}
