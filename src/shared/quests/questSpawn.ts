// shared/quests/questSpawn.ts — a step that SAYS it spawns an NPC, read once for the graph and the overlay's
// waypoints (owner, 2026-12-03, on the Fiery Avenger's "Kill Miragul" node: "it's not obvious that you need
// to turn something in to get him to fight you"). Pure.
//
// THE PARSER (questWay.ts's spawner rule, moved here so both read one rule): a step's words say it spawns
// `name` when they read "spawn / spawns / spawning / respawn <name>" ("Hand Miragul's Phylactery to the Lich
// of Miragul to spawn Miragul", "Doing so will spawn Inte Akera", "spawning Faelin Bloodbriar") or "<name>
// (will) spawn(s)" ("so the Sister of the Spire spawns on Drake Island"). The name is matched whole: an
// article or a `#` before it, any case, any quote mark, and never as part of a longer name ("Miragul's
// Phylactery" is not Miragul; "Lich of Miragul" is not Miragul because the words must say SPAWN Miragul; where
// the quest names both "Stanos" and "Stanos Herkanor", "to spawn Stanos Herkanor" is only the longer one). A quest's
// pairing also takes a name's short form, its capitalized first word ("to spawn Renux" for Renux Herkanor:
// `questNpcShortForms`, below). "despawn" never reads as spawn. A step never spawns its own NPC ("Kill Talym Shoontar, who spawns in the
// tunnels").
//
// THE GRAPH RULE (questStepTree.ts `linkSpawns`): a step spawning X comes before every step of its quest
// whose NPC is X (kill, hand-in, talk, loot from X): the nearest such step earlier in page order is the one
// (Plane of Sky's six "Sirran spawns" each spawn the next Sirran), and a step that already waits on it keeps
// its path. An edge that would close a loop is refused. The NPC step reads "Spawn first: ..." until the
// spawn step is done (ticked, or a hand-in the log saw); the spawn step reads "Spawns: X".

import type { QuestGraphNode } from './questGraphTypes'
import { shortTitle } from './questText'

/** An NPC's name for matching: case, quote marks, a leading `#` and article, and spacing folded. */
export function questNpcFold(name: string): string {
  return name
    .toLowerCase()
    .replace(/[`’´‘]/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^#\s*/, '')
    .replace(/^(?:an?|the) /, '')
    .replace(/^#\s*/, '')
}

const escapeRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** The folded name as a pattern: its spaces any run of spaces, its quote marks any quote mark. */
function namePattern(name: string): string {
  return questNpcFold(name)
    .split(' ')
    .map((w) => escapeRe(w).replace(/'/g, "['`’´‘]"))
    .join('\\s+')
}

const QUOTES = "'`’´‘"
const LEAD = '(?:the\\s+|an?\\s+)?#?'
/** No letter, digit or quote mark right after the name: "Miragul's Phylactery" is not Miragul. */
const END = `(?![\\w${QUOTES}])`
/** "X spawns" only where X starts a clause (after punctuation, "so", "then", "once", "until", "when", "this
 *  makes") or follows an article: "an aggro Enraged spectral librarian will spawn" is not "a Spectral librarian". */
const CLAUSE = `(?:(?:(?:^|[^\\w\\s${QUOTES}])\\s*|\\b(?:makes?|so|then|once|until|when)\\s+)${LEAD}|\\b(?:the|an?)\\s+#?)`

const cache = new Map<string, RegExp>()

function spawnRe(name: string): RegExp | undefined {
  const key = questNpcFold(name)
  if (key === '') return undefined
  let re = cache.get(key)
  if (re === undefined) {
    const n = namePattern(name)
    // group 1: the name after "spawn"; groups 2 and 3: the name, and the "will spawn" after it
    re = new RegExp(`\\b(?:re)?spawn(?:s|ing)?\\s+${LEAD}(${n})${END}|${CLAUSE}(${n})(\\s+(?:will\\s+)?spawns?)\\b`, 'gi')
    cache.set(key, re)
  }
  return re
}

/** Where in `text` the words say they spawn `name`: the name's [start, end) at each place. */
export function questSpawnSpans(text: string, name: string): [number, number][] {
  const re = spawnRe(name)
  if (re === undefined) return []
  return [...text.matchAll(re)].map((m) => {
    const end = m.index + m[0].length - (m[3]?.length ?? 0)
    return [end - (m[1] ?? m[2] ?? '').length, end]
  })
}

/** The words say they spawn `name` (see the header). */
export const questSpawnSays = (text: string, name: string): boolean => questSpawnSpans(text, name).length > 0

/** Same NPC by the fold. */
export const questSameNpc = (a: string | undefined, b: string | undefined): boolean => a !== undefined && b !== undefined && questNpcFold(a) === questNpcFold(b)

/** The spawn step in words for its NPC step: "give Miragul's Phylactery to Lich of Miragul (spawns Miragul)". */
export function questSpawnWords(spawner: Pick<QuestGraphNode, 'verb' | 'text' | 'lines' | 'spawns'>): string {
  const what = shortTitle([spawner.verb, spawner.text ?? ''].find((w) => w !== '') ?? spawner.lines[1], 60)
  const lead = what.charAt(0).toLowerCase() + what.slice(1)
  return spawner.spawns === undefined || spawner.spawns.length === 0 ? lead : `${lead} (spawns ${spawner.spawns.join(', ')})`
}

/** The spawn step's own line: "Spawns: Miragul"; '' when the step spawns nothing a step of its quest names. */
export function questSpawnsLine(n: Pick<QuestGraphNode, 'spawns'>): string {
  return n.spawns === undefined || n.spawns.length === 0 ? '' : `Spawns: ${n.spawns.join(', ')}`
}

/** The spawn steps an NPC step waits on, as nodes of the graph (a key the graph left out is skipped). */
export function questSpawnersOf(n: Pick<QuestGraphNode, 'spawnedBy'>, byKey: ReadonlyMap<string, QuestGraphNode>): QuestGraphNode[] {
  return (n.spawnedBy ?? []).flatMap((k) => byKey.get(k) ?? [])
}

/** One spawn link of a quest: `spawner`'s words say it spawns the NPC `target` acts on. */
export interface QuestSpawnPair<S> {
  spawner: S
  target: S
  /** the NPC, as the target step names it */
  npc: string
}

/** The words a step's spawn is read from: its line and the advice tail split off it. */
const wordsOf = (s: { text: string; note?: string }): string => (s.note === undefined ? s.text : `${s.text} ${s.note}`)

/** Titles that open many NPC names: never a name's short form on their own (scripts/sources/questReviewNeeded.ts reads
 *  the same list). */
export const QUEST_NPC_TITLES: ReadonlySet<string> = new Set(['captain', 'guard', 'lord', 'lady', 'general', 'priestess', 'priest', 'master', 'king', 'queen', 'warlord', 'trooper', 'sheriff', 'keeper', 'royal', 'high', 'elder', 'brother', 'sister', 'father', 'mother', 'emissary', 'scout', 'sergeant', 'commander'])

/**
 * THE SHORT FORM (owner, 2026-12-14, Rogue Epic: "The Give to Yendar Starpyre spawns a mob Renux Herkanor which you kill,
 * so the link should go to that mob/step"; the page says "to spawn Renux"). A quest's NPC name of two words or more,
 * written with a capital, may be named by its first word when that word has 4 letters or more, is no article or title
 * (QUEST_NPC_TITLES), and opens no other NPC name of the quest nor is one ("Stanos" stays Stanos where a step names
 * him). Folded NPC name -> folded short form. Checked by hand on every page it touched (2026-12-14): Jhassad (Cleric
 * Epic), Doldigun (Coldain Ring Quests), Renux (Rogue Epic, Stanos' Head), Arantir (Wizard Epic); Druid Epic's
 * "spawn the corrupted ..." (five NPCs open with Corrupted) and the Shaman Epic's "spawn the spirit" are no names.
 */
export function questNpcShortForms(names: Iterable<string>): Map<string, string> {
  const all = [...new Set([...names].map((n) => n.trim()))]
  const folds = new Set(all.map(questNpcFold))
  const opens = new Map<string, number>()
  for (const f of folds) opens.set(f.split(' ')[0], (opens.get(f.split(' ')[0]) ?? 0) + 1)
  const out = new Map<string, string>()
  for (const n of all) {
    const words = questNpcFold(n).split(' ')
    const first = words[0]
    const proper = words.length > 1 && /^[A-Z]/.test(n) && !/^(?:a|an|the)\s/i.test(n)
    if (proper && first.length >= 4 && !QUEST_NPC_TITLES.has(first) && opens.get(first) === 1 && !folds.has(first)) out.set(questNpcFold(n), first)
  }
  return out
}

/** Where the words name the short form as a name: written with a capital ("to spawn Renux", never "spawn the spirit"). */
const shortSpans = (words: string, short: string | undefined): [number, number][] => (short === undefined ? [] : questSpawnSpans(words, short).filter(([at]) => /[A-Z]/.test(words.charAt(at))))

/**
 * A quest's spawn links, over its drawn steps in page order: each step naming an NPC is paired with the
 * nearest EARLIER step whose words say they spawn that NPC, else the first later one (never itself, never a
 * step of that NPC).
 */
export function questSpawnPairs<S extends { text: string; note?: string; npc?: string; order: number }>(steps: readonly S[]): QuestSpawnPair<S>[] {
  const names = new Map<string, string>()
  for (const s of steps) if (s.npc !== undefined && questNpcFold(s.npc) !== '' && !names.has(questNpcFold(s.npc))) names.set(questNpcFold(s.npc), s.npc)
  if (names.size === 0) return []
  const shorts = questNpcShortForms(names.values())
  const says = new Map<S, Set<string>>()
  for (const s of steps) {
    const own = s.npc === undefined ? '' : questNpcFold(s.npc)
    const words = wordsOf(s)
    // the whole name, or its short form ("to spawn Renux" for Renux Herkanor: questNpcShortForms)
    const hit = [...names].map(([k, name]) => [k, [...questSpawnSpans(words, name), ...shortSpans(words, shorts.get(k))]] as const).filter(([, at]) => at.length > 0)
    // "to spawn Stanos Herkanor" says Stanos Herkanor, not a step's shorter "Stanos": a name read only inside
    // another name read at the same place does not count; then a step never spawns its own NPC
    const inside = (a: readonly [number, number], b: readonly [number, number]): boolean => b[0] <= a[0] && a[1] <= b[1] && b[1] - b[0] > a[1] - a[0]
    const got = new Set(hit.filter(([k, at]) => k !== own && at.some((a) => !hit.some(([o, bs]) => o !== k && bs.some((b) => inside(a, b))))).map(([k]) => k))
    if (got.size > 0) says.set(s, got)
  }
  const out: QuestSpawnPair<S>[] = []
  for (const t of steps) {
    if (t.npc === undefined) continue
    const k = questNpcFold(t.npc)
    const all = [...says].filter(([s, got]) => s !== t && got.has(k))
    const before = all.filter(([s]) => s.order < t.order)
    // a page listing its steps first and the walkthrough after ("Spawn and kill a Dark Elf Corruptor", then
    // "Give Teloa ..., spawning a Dark Elf Corruptor"): no spawn before it, the first one after
    const near = before[before.length - 1] ?? all[0]
    if (near !== undefined) out.push({ spawner: near[0], target: t, npc: t.npc })
  }
  return out
}
