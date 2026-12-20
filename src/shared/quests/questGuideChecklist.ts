// quests/questGuideChecklist.ts — the Wiki guide's Checklist lines tied to the quest's own steps (owner,
// 2026-12-07: "steps aren't checked off and greyed out when they are done"). A tied line shows its step's
// done state, read from the same graph the Graph and List views draw (questLegend.ts `questNodeFinished`:
// done, held or met), so the guide can never say more than the steps do. Pure.
//
// CONSERVATIVE BY RULE (the coordinator's brief: "only match when the bullet names the step's item/NPC/mob
// unambiguously"). A line is tied by the first rule that holds, else it stays a plain bullet:
//   line     its words are a step's own line (the quest pack reads its steps from these very lines), or one of
//            the page lines the pack folded into a step (`notes`);
//   kill     it starts "Kill" and names exactly one kill step's NPC;
//   give     it starts "Give" / "Hand" / "Take" / "Bring" / "Turn in" and names exactly one hand-in step's NPC
//            (a kill or give line ties by these two rules or not at all: "Give Inte Akera ... Warmly Faction
//            Needed with Deepwater Knights" is the hand-in, not the faction gate);
//   faction  it speaks of a faction and names exactly one faction gate's faction AND its standing;
//   item     it starts with getting ("Get", "Obtain", "Loot", "Collect", "Receive", "Quest for", "Buy") or is
//            only item links, and every item it gets is exactly one step's item; a line naming several ties
//            to all of them (done when all are). What a getting line names after " from", " by", " via" is
//            where it comes from ("Obtain Rune of Bleve from Derasinal by giving Jualicn's Token"), not more
//            to get.
// Names are matched case-folded, quotes and backquotes as one ("Magi`kot", "Magi'kot"); a name in plain words
// counts only as whole words. Measured on The Torrid Corruptor, Magician Epic Quest and Bat Wings
// (tests/questGuideChecklist.test.mts).

import type { WikiBlock, WikiItem, WikiList, WikiRun } from '../wikiText/wikiTextTypes'
import { runsText, wikiTextSections } from '../wikiText/wikiTextHints'
import type { QuestGraphNode } from './questGraphTypes'
import { questNodeFinished } from './questLegend'
import { isQuestChecklistTitle } from './questGuide'

export type QuestGuideTieRule = 'line' | 'faction' | 'kill' | 'give' | 'item'

export interface QuestGuideTie {
  /** the graph node keys the line stands for (one, or every item a getting line names) */
  keys: string[]
  rule: QuestGuideTieRule
}

/** The slice of a graph node the matcher reads. */
export type QuestGuideNode = Pick<QuestGraphNode, 'key' | 'kind' | 'item' | 'yields' | 'npc' | 'faction' | 'standing' | 'text' | 'notes' | 'state'>

/** Words for comparing: lower case, one kind of quote, no other punctuation, spaces folded. */
export function guideWords(s: string): string {
  return s
    .toLowerCase()
    .replace(/[`’‘´]/g, "'")
    .replace(/[^a-z0-9' ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/** `name` appears in `words` as whole words (both already `guideWords`). */
const hasWords = (words: string, name: string): boolean => name !== '' && ` ${words} `.includes(` ${name} `)

const GETTING = /^(?:get|obtain|loot|collect|acquire|receive|quest for|buy|purchase)\b/
const KILL = /^kill\b/
const GIVE = /^(?:give|hand|take|bring|turn in)\b/

/** The names a line links (each link's page and its words). */
function linkNames(runs: readonly WikiRun[]): string[] {
  return [...new Set(runs.filter((r) => r.t === 'link').flatMap((r) => [r.page ?? '', r.s]).map(guideWords).filter((s) => s !== ''))]
}

/** The line is nothing but item links (and "and", commas, "the"): a sub-bullet listing what to get. */
function onlyLinks(runs: readonly WikiRun[]): boolean {
  const rest = runs.filter((r) => r.t !== 'link').map((r) => r.s).join(' ')
  return runs.some((r) => r.t === 'link') && guideWords(rest).replace(/\b(?:and|or|the|a|an)\b/g, '').trim() === ''
}

export interface QuestGuideIndex {
  byLine: Map<string, string[]>
  byItem: Map<string, string[]>
  kills: QuestGuideNode[]
  gives: QuestGuideNode[]
  gates: QuestGuideNode[]
}

function push(m: Map<string, string[]>, k: string, key: string): void {
  if (k === '') return
  const list = m.get(k) ?? []
  if (!list.includes(key)) list.push(key)
  m.set(k, list)
}

function indexNodes(nodes: readonly QuestGuideNode[]): QuestGuideIndex {
  const ix: QuestGuideIndex = { byLine: new Map(), byItem: new Map(), kills: [], gives: [], gates: [] }
  for (const n of nodes) {
    for (const line of [n.text ?? '', ...(n.notes ?? [])]) push(ix.byLine, guideWords(line), n.key)
    for (const item of [n.item ?? '', ...(n.yields ?? [])]) push(ix.byItem, guideWords(item), n.key)
  }
  ix.kills.push(...nodes.filter((n) => n.kind === 'kill' && n.npc !== undefined))
  ix.gives.push(...nodes.filter((n) => n.kind === 'hand' && n.npc !== undefined))
  ix.gates.push(...nodes.filter((n) => n.kind === 'gate' && n.faction !== undefined && n.standing !== undefined))
  return ix
}

/** The one node of `pool` whose NPC the line names (a link or whole words), or undefined (none, or several). */
function oneByNpc(pool: readonly QuestGuideNode[], words: string, links: readonly string[]): QuestGuideNode | undefined {
  const hits = pool.filter((n) => {
    const npc = guideWords(n.npc ?? '')
    return links.includes(npc) || hasWords(words, npc)
  })
  return hits.length === 1 ? hits[0] : undefined
}

function byFaction(ix: QuestGuideIndex, words: string, links: readonly string[]): QuestGuideTie | undefined {
  if (!hasWords(words, 'faction')) return undefined
  const hits = ix.gates.filter((g) => {
    const f = guideWords(g.faction ?? '')
    return (links.includes(f) || hasWords(words, f)) && hasWords(words, guideWords(g.standing ?? ''))
  })
  return hits.length === 1 && hits[0] !== undefined ? { keys: [hits[0].key], rule: 'faction' } : undefined
}

/** Where a getting line stops naming what it gets: " from X", " by giving X", " via X" name the source. */
const SOURCE_WORD = /\s(?:by|from|for|via|off|with|in exchange)\s/i

/** The links of what a line gets: all of an only-links line, those before the source words of a getting line. */
function gotLinks(runs: readonly WikiRun[]): WikiRun[] {
  const stop = runsText(runs).search(SOURCE_WORD)
  const out: WikiRun[] = []
  let at = 0
  for (const r of runs) {
    if (stop >= 0 && at >= stop) break
    if (r.t === 'link') out.push(r)
    at += r.t === 'br' ? 1 : r.s.length
  }
  return out
}

function byItems(ix: QuestGuideIndex, words: string, runs: readonly WikiRun[]): QuestGuideTie | undefined {
  const only = onlyLinks(runs)
  if (!GETTING.test(words) && !only) return undefined
  const keys: string[] = []
  for (const r of only ? runs.filter((x) => x.t === 'link') : gotLinks(runs)) {
    const named = [...new Set([guideWords(r.page ?? ''), guideWords(r.s)])].map((n) => ix.byItem.get(n)).filter((k) => k !== undefined)
    if (named.length === 0) continue
    // one item, one step: an item two steps make (or two spellings meaning two steps) ties nothing
    const one = new Set(named.flat())
    if (one.size !== 1) return undefined
    const key = [...one][0] ?? ''
    if (!keys.includes(key)) keys.push(key)
  }
  return keys.length === 0 ? undefined : { keys, rule: 'item' }
}

/** One Checklist line's tie, or undefined for a plain bullet. */
export function questGuideTie(runs: readonly WikiRun[], ix: QuestGuideIndex): QuestGuideTie | undefined {
  const words = guideWords(runsText(runs))
  if (words === '') return undefined
  const line = ix.byLine.get(words)
  if (line !== undefined) return { keys: [...line], rule: 'line' }
  const links = linkNames(runs)
  if (KILL.test(words)) {
    const n = oneByNpc(ix.kills, words, links)
    return n === undefined ? undefined : { keys: [n.key], rule: 'kill' }
  }
  if (GIVE.test(words)) {
    const n = oneByNpc(ix.gives, words, links)
    return n === undefined ? undefined : { keys: [n.key], rule: 'give' }
  }
  // a kill or a hand-in that also says which faction it needs is that step, never the faction gate
  return byFaction(ix, words, links) ?? byItems(ix, words, runs)
}

/** Every line of the page's Checklist section(s) (`isQuestChecklistTitle`) and of its own checkbox list (`check`),
 *  nested lines too, in reading order. */
export function checklistLines(blocks: readonly WikiBlock[]): WikiItem[] {
  const out: WikiItem[] = []
  const walk = (l: WikiList): void => {
    for (const it of l.items) {
      if (l.kind !== 'dl' && it.runs.length > 0) out.push(it)
      it.sub.forEach(walk)
    }
  }
  for (const s of wikiTextSections(blocks)) {
    const titled = isQuestChecklistTitle(s.title)
    for (const b of s.blocks) if (b.k === 'list' && (titled || b.check === true)) walk(b.list)
  }
  return out
}

/** The page's top sections that hold its checklist: named so (`isQuestChecklistTitle`), or holding the page's
 *  own checkbox list (Ranger epic's "Highlights", the "= Summary =" pages). */
export function checklistSections(blocks: readonly WikiBlock[]): Set<string> {
  const out = new Set<string>()
  for (const s of wikiTextSections(blocks)) if (isQuestChecklistTitle(s.title) || s.blocks.some((b) => (b.k === 'list' || b.k === 'p') && b.check === true)) out.add(s.title)
  return out
}

/** The Checklist's lines the guide draws as rows with a ring (owner, 2026-12-08: the Magician epic's checklist,
 *  one checkbox row per step): every line but a lead-in ending in ":" ("Suggested tasks to complete first:"). */
export function questGuideCheckRows(blocks: readonly WikiBlock[]): Set<WikiItem> {
  return new Set(checklistLines(blocks).filter((it) => !/:\s*$/.test(runsText(it.runs))))
}

/** The Checklist's lines tied to the graph's nodes (header comment); an untied line is not in the map. */
export function questGuideChecklist(blocks: readonly WikiBlock[], nodes: readonly QuestGuideNode[]): Map<WikiItem, QuestGuideTie> {
  const ix = indexNodes(nodes)
  const out = new Map<WikiItem, QuestGuideTie>()
  for (const it of checklistLines(blocks)) {
    const tie = questGuideTie(it.runs, ix)
    if (tie !== undefined) out.set(it, tie)
  }
  return out
}

/** A tie's done state: every node it stands for finished, as the Graph and List views read it. */
export function questGuideTieDone(tie: QuestGuideTie, byKey: ReadonlyMap<string, Pick<QuestGuideNode, 'state'>>): boolean {
  return tie.keys.every((k) => {
    const n = byKey.get(k)
    return n !== undefined && questNodeFinished(n.state)
  })
}

/** How many of the Checklist's lines are tied, of how many: the match rate the tests report. */
export function questGuideMatchRate(blocks: readonly WikiBlock[], nodes: readonly QuestGuideNode[]): { tied: number; lines: number; byRule: Record<QuestGuideTieRule, number> } {
  const lines = checklistLines(blocks)
  const ties = questGuideChecklist(blocks, nodes)
  const byRule: Record<QuestGuideTieRule, number> = { line: 0, faction: 0, kill: 0, give: 0, item: 0 }
  for (const t of ties.values()) byRule[t.rule]++
  return { tied: ties.size, lines: lines.length, byRule }
}
