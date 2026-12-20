// shared/quests/questOverlay.ts — what the quest overlay draws, and how it gets there (plan D30: "a
// quest overlay so they don't have to exit and come back to the app, it needs to be LIST VIEW only
// and very very simple, but have all the icons"). Pure.
//
// THE SKY QUEST OVERLAY'S ARRANGEMENT. The main window builds the plan's graph with the tab's own
// data, progress and evidence (features/quests/QuestOverlayPublisher.tsx, mounted only while the
// overlay is open) and writes the open steps as rows to one localStorage key; the overlay window,
// which shares that origin's storage, reads the key and follows its `storage` events. So the
// overlay derives no step, count or mark of its own and never disagrees with the tab.
//
// A TICK GOES BACK THE SAME WAY. The overlay writes a request (row key, the keys its Done box
// writes, the value) to a second key; the main window's publisher hears the `storage` event and
// sends it through the tab's own write door (the progress seam), only when its own Done box for
// that row still says the same thing. Main pushes the new progress to the main window, the rows
// are rebuilt and written, and the overlay redraws: the tab and the overlay read one store.
//
// Both keys are the main window's data (defined here, not under overlay/), so an overlay reset
// leaves them alone.

import type { QuestGraph, QuestGraphNode } from './questGraphTypes'
import { questNodeHave } from './questHeld'
import { NO_MARKS, type QuestNodeMarks } from './questMarks'
import { questDoneBox, type QuestDoneBox } from './questNodeLog'
import { questOpenSteps, type QuestLack } from './questReady'
import type { QuestOverlayTreeKind, QuestOverlayTreeRow } from './questOverlayTree'
import type { QuestWay } from './questWay'
import { questFocus, questFocusInputWords, questFocusOutWords, type QuestFocus } from './questFocus'
import { questInHand, questMakeWords, type QuestHandOver } from './questTakes'
import { questAwayTag } from './questAway'
import { questStepPlace, questStepZones } from './questZone'
import type { QuestDetailIndex, QuestItemIndex, QuestNpcIndex } from './types'
import { questIsWikiDeleted } from './questWikiDeleted'
import { questWayNote } from './questOtherWays'
import { questNodeSays } from './questSay'
import { questTakesLines } from './questWaitTime'
import { readQuestGrab, type QuestGrab } from './questGrabList'

export const QUEST_OVERLAY_KEY = 'eq.questOverlay.rows'
export const QUEST_OVERLAY_TICK_KEY = 'eq.questOverlay.tick'

/** Ticked from the overlay this session: kept on screen, struck, so a slip can be taken back. */
export const QUEST_OVERLAY_RECENT_MAX = 5

export interface QuestOverlayRow {
  /** the graph node key */
  key: string
  /** "Give Cloth Shirt to Altunic Jartin" */
  verb: string
  /** the step's zone; of several, the nearest to the player (questOverlayZones.ts) */
  zone?: string
  /** every zone the step can be done in, when there are several (or one known of more), the nearest first. Optional, as
   *  the two after it: an older payload has only `zone` */
  zones?: string[]
  /** there are more places than the data lists */
  zonesMore?: true
  /** how the item is got in `zone` when the step's words name no source there: "drops from A bat" */
  at?: string
  /** the quest pages the step serves */
  quests: string[]
  /** ready: everything it needs is in hand; done: ticked from the overlay while it is open */
  state: 'ready' | 'todo' | 'done'
  marks: QuestNodeMarks
  lacks: QuestLack[]
  /** "2 / 4", only where a count is needed or some is held (questNodeHave) */
  count?: string
  /** the count is short of the need */
  short?: true
  /** "1 of 3 in hand": a step that takes several things (its verb names them) */
  inHand?: string
  /** a ready step one of whose inputs is held but not on you: "Get from bank first: Block of Permafrost" (questAway.ts;
   *  owner 2026-12-08, "It's not in my hand it's in my bank"), drawn yellow in place of the ready dot */
  fetch?: string
  /** the hover card's first line, "Turn in: SoulFire (0 of 1; from: Zimel's Blades) → Reward: Blessing of
   *  Nobility" (questFocus.ts, the step panel's focus block): each input already in words */
  focus?: QuestOverlayFocus
  /** "Altunic Jartin (120, -340)": the NPC, with its spot when the data has one */
  npc?: string
  box: QuestDoneBox | null
  /** zones between the player's zone and the step's (0 = here); absent when unknown */
  hops?: number
  /** steps that can be done at the same time share this key (Focus counts them as one): the page's
   *  any-order number, else the step they all lead to (siblings under one hand-in) */
  set?: string
  /** what the step is for: the step it feeds, or its quest when it is the final one (the Closest zone
   *  sort's second line: "for: Give Ghoulbane to Inte Akera") */
  for?: string
  /** a quest it serves is a page the wiki marks for deletion ("No longer in game"): a planned quest is
   *  never hidden, it is marked */
  gone?: true
  /** where the step happens, when the quest data states a spot (questWay.ts): the row's copy-a-waypoint
   *  icon; absent = no icon */
  way?: QuestWay
  /** the step's words to say, one per say line (questSay.ts): the row's `/say` copy buttons; absent = none */
  says?: string[]
  /** whom to target before the /say (the step's NPC, bare): the copy's note */
  sayTo?: string
  /** a hand-in's follow-up talk: the walkthrough's lead-in between the hand-in and the say (questSayChain.ts), shown as
   *  a visible line (questOverlayView.ts `questOverlayAfterLine`) */
  after?: string
  /** the walkthrough's warnings for the step (questPageWarns.ts), shown as one short visible line
   *  (questOverlayView.ts `questOverlayWarnLine`) */
  warns?: string[]
  /** the first talk of a timed run: how long it takes, short (`~1 hour`, questWaitTime.ts), before the warnings */
  waitShort?: string
  /** the raid targets the step fights (questRaidMark.ts, owner Q50 2026-12-08): a short visible line, `questRaidShort` */
  raid?: string[]
}

/** The hover card's "Turn in → Reward" line: the verbs, each input in words with its tick, what follows them
 *  ("from Lord Nagafen"), what the step gives. An optional payload field (no version bump). */
export interface QuestOverlayFocus {
  inVerb: string
  inputs: QuestHandOver[]
  /** "1 of 3 in hand" when the step takes several */
  inHand?: string
  tail?: string
  /** "Reward", "Loot", "Makes"; absent when the step gives nothing to name */
  outVerb?: string
  outputs?: string[]
  /** "Spawns: Miragul" (with the page's caution) on a step that spawns another step's NPC (questSpawn.ts);
   *  the NPC step's "Spawn first" rides its `lacks` */
  spawns?: string
}

/** The focus block's words as the overlay carries them; `items`: an item by its real name (questItemShownName). */
export function questOverlayFocus(f: QuestFocus, items?: QuestItemIndex): QuestOverlayFocus {
  return {
    inVerb: f.inVerb,
    inputs: f.inputs.map((i) => ({ label: questFocusInputWords(i), done: i.done, ...(i.away === undefined ? {} : { away: questAwayTag(i.away) }) })),
    ...(f.inHand === '' ? {} : { inHand: f.inHand }),
    ...(f.tail === undefined ? {} : { tail: f.tail }),
    // a kill dropping two items carries each with its own count: "Miragul's Robe (1 of 1)"
    ...(f.outVerb === '' || f.outputs.length === 0 ? {} : { outVerb: f.outVerb, outputs: questFocusOutWords(f, items) }),
    ...(f.spawns === undefined ? {} : { spawns: f.spawnsNote === undefined ? f.spawns : `${f.spawns} · ${f.spawnsNote}` })
  }
}

/** The payload's shape version: 2 added `tree`. An older overlay window ignores what it does not know;
 *  a newer one reading an older payload (no `tree`) draws the flat list. */
export const QUEST_OVERLAY_VERSION = 2

export interface QuestOverlayPayload {
  v?: number
  /** the quest data and the character's progress have both arrived */
  loaded: boolean
  /** the log's character; absent before one is known */
  character?: string
  /** main has no character at all (no log found yet); absent while it is being asked */
  noCharacter?: true
  /** the player's zone, from the log */
  zone?: string
  /** quests in the plan */
  plan: number
  /** open steps in "what is next" order, then the steps ticked from the overlay */
  rows: QuestOverlayRow[]
  /** the plan as indented rows (the "Next" sort's tree, questOverlayTree.ts); absent from an older payload */
  tree?: QuestOverlayTreeRow[]
  /** the plan's Grab from bank list (questGrab.ts, owner 2026-12-16); absent when there is nothing to fetch, or while the
   *  log's ticks are still coming */
  grab?: QuestGrab
  /** the main window's note while the log's ticks are still coming (shared/logReadWords.ts stillReadingLine);
   *  the overlay prints it as one quiet line, so unticked steps do not read as final (owner, 2026-12-05) */
  logNote?: string
}

export const EMPTY_QUEST_OVERLAY: QuestOverlayPayload = { loaded: false, plan: 0, rows: [] }

export interface QuestOverlayRowsInput {
  graph: QuestGraph
  standings: Readonly<Record<string, string>>
  ticks: Readonly<Partial<Record<string, boolean>>>
  full: boolean
  loading: boolean
  npcs: QuestNpcIndex
  /** node keys ticked from the overlay this session, newest last */
  recent: readonly string[]
  /** the factions the player marked don't care (plan D32): their losses are not marked */
  ignored?: ReadonlySet<string>
  /** quest pages the wiki marks for deletion (`questIsWikiDeleted`): their rows wear a mark */
  gone?: ReadonlySet<string>
  /** the quest data's details (a plain step's own kind for the focus line, questFocus.ts) */
  details?: QuestDetailIndex
  /** a quest page's name, when the catalog has it (a sub-quest input's "from:") */
  questName?: (page: string) => string | undefined
  /** the quest items: the focus line names an item by its real name (questItemShownName) */
  items?: QuestItemIndex
}

function npcLine(n: QuestGraphNode, npcs: QuestNpcIndex): string | undefined {
  if (n.npc === undefined) return undefined
  const loc = npcs[n.npc]?.loc
  return loc === undefined ? n.npc : `${n.npc} (${String(loc.y)}, ${String(loc.x)})`
}

/** The key a step shares with the steps that can be done at the same time (Malkil: "a way to show which
 *  steps are concurrent with each other"): the page's any-order group, else the first step it leads to. */
export function questConcurrentKey(n: Pick<QuestGraphNode, 'group' | 'step' | 'parents'>): string | undefined {
  if (n.group !== undefined && n.step !== undefined) return `g:${n.step.page}:${String(n.group)}`
  const [parent] = n.parents
  return parent === undefined ? undefined : `p:${parent}`
}

/** What a step is for: the first step it feeds, else (a final step) its quest. */
function forOf(n: QuestGraphNode, g: QuestGraph): Pick<QuestOverlayRow, 'for'> {
  const parent = n.parents.map((k) => g.byKey.get(k)).find((p) => p !== undefined && p.kind !== 'gate')
  const what = parent?.verb ?? n.qs[0]
  return what === undefined || what === '' ? {} : { for: what }
}

/** The step's focus line in words (questFocus.ts), items by their real names. */
function focusOf(n: QuestGraphNode, x: QuestOverlayRowsInput): { focus: QuestOverlayFocus; fetch?: string } {
  const ctx = { byKey: x.graph.byKey, standings: x.standings, npcs: x.npcs, ...(x.details === undefined ? {} : { details: x.details }), ...(x.questName === undefined ? {} : { questName: x.questName }), ...(x.items === undefined ? {} : { items: x.items }) }
  const f = questFocus(n, ctx)
  return { focus: questOverlayFocus(f, x.items), ...(f.status.tone === 'fetch' && n.fetch !== undefined ? { fetch: f.status.text } : {}) }
}

/** The row's say lines and whom they go to, and a hand-in's follow-up lead-in (questSayChain.ts). */
function sayOf(n: QuestGraphNode, x: QuestOverlayRowsInput): Pick<QuestOverlayRow, 'says' | 'sayTo' | 'after' | 'warns' | 'waitShort'> {
  const says = questNodeSays(n)
  // one kill in place of a run of steps, and a faction loss nobody knows (questOtherWays.ts), then the page's own
  const warns = [...questWayNote(n), ...(n.pageWarns ?? [])]
  return {
    ...(says.length === 0 ? {} : { says, ...(n.npc === undefined ? {} : { sayTo: n.npc }) }),
    ...(n.afterLead === undefined ? {} : { after: n.afterLead }),
    ...(warns.length === 0 ? {} : { warns }),
    ...(n.waitRun === undefined ? {} : { waitShort: questTakesLines(n.waitRun, x.graph.byKey.values()).short })
  }
}

/** Every zone the step can be done in, its own source's first; the publisher then puts the nearest first. */
function placeOf(n: QuestGraphNode, npcs: QuestNpcIndex): Pick<QuestOverlayRow, 'zone' | 'zones' | 'zonesMore'> {
  const zones = questStepZones(n, npcs)
  if (zones.length === 0) return {}
  const more = questStepPlace(n, npcs).zonesMore === true
  return { zone: zones[0], ...(zones.length > 1 || more ? { zones } : {}), ...(more ? { zonesMore: true as const } : {}) }
}

function rowOf(n: QuestGraphNode, base: Pick<QuestOverlayRow, 'state' | 'marks' | 'lacks'>, x: QuestOverlayRowsInput): QuestOverlayRow {
  const npc = npcLine(n, x.npcs)
  const set = questConcurrentKey(n)
  // one count a row (owner 2026-12-16): what is in hand on a step taking several things, else have / need
  const inHand = [questInHand(n), questMakeWords(n)].filter((w) => w !== '').join(' · ')
  const count = inHand === '' ? questNodeHave(n) : ''
  const { focus, ...fetch } = focusOf(n, x)
  return {
    key: n.key,
    verb: n.verb,
    ...placeOf(n, x.npcs),
    quests: n.qs,
    ...base,
    ...(count === '' ? {} : { count }),
    ...(count !== '' && n.have < n.need ? { short: true as const } : {}),
    ...(inHand === '' ? {} : { inHand }),
    ...fetch,
    focus,
    ...(npc === undefined ? {} : { npc }),
    ...(set === undefined ? {} : { set }),
    ...forOf(n, x.graph),
    ...(x.gone !== undefined && n.qs.some((q) => x.gone?.has(q) === true) ? { gone: true as const } : {}),
    ...sayOf(n, x),
    ...(n.raid === undefined ? {} : { raid: n.raid }),
    box: questDoneBox(n, x.ticks, { full: x.full, loading: x.loading })
  }
}

/** The pages among `pages` the wiki marks for deletion (a plan's quests): their overlay rows wear the mark. */
export function questWikiDeletedPages(pages: readonly string[], details: QuestDetailIndex): Set<string> {
  return new Set(pages.filter((p) => questIsWikiDeleted(details[p])))
}

/** The plan's open steps as overlay rows ("what is next" order), then the recent ticks still done. */
export function questOverlayRows(x: QuestOverlayRowsInput): QuestOverlayRow[] {
  const open = questOpenSteps(x.graph, x.standings, x.ignored).flatMap((s) => {
    const n = x.graph.byKey.get(s.key)
    return n === undefined ? [] : [rowOf(n, { state: s.state === 'ready' ? 'ready' : 'todo', marks: s.marks, lacks: s.lacks }, x)]
  })
  const shown = new Set(open.map((r) => r.key))
  const done = x.recent.flatMap((k) => {
    const n = x.graph.byKey.get(k)
    if (n === undefined || shown.has(k) || n.state !== 'done') return []
    return [rowOf(n, { state: 'done', marks: NO_MARKS, lacks: [] }, x)]
  })
  return [...open, ...done]
}

/** Keep `key` among the recent ticks (newest last, at most QUEST_OVERLAY_RECENT_MAX), or drop it. */
export function questOverlayRecent(recent: readonly string[], key: string, keep: boolean): string[] {
  const rest = recent.filter((k) => k !== key)
  return keep ? [...rest, key].slice(-QUEST_OVERLAY_RECENT_MAX) : rest
}

/** The note while the log's ticks are still coming, else the Grab from bank list: a step not ticked yet would ask for
 *  what it has had. */
function grabOrNote(p: { loaded: boolean; grab?: QuestGrab; logNote?: string | null }): Pick<QuestOverlayPayload, 'grab' | 'logNote'> {
  const note = p.logNote ?? ''
  if (note !== '') return { logNote: note }
  return p.loaded && p.grab !== undefined && p.grab.places.length > 0 ? { grab: p.grab } : {}
}

export function buildQuestOverlayPayload(p: { loaded: boolean; character?: string; noCharacter?: boolean; zone?: string; plan: number; rows: QuestOverlayRow[]; tree?: QuestOverlayTreeRow[]; grab?: QuestGrab; logNote?: string | null }): QuestOverlayPayload {
  return {
    v: QUEST_OVERLAY_VERSION,
    loaded: p.loaded,
    ...(p.character === undefined || p.character === '' ? {} : { character: p.character }),
    ...(p.noCharacter === true ? { noCharacter: true as const } : {}),
    ...(p.zone === undefined || p.zone === '' ? {} : { zone: p.zone }),
    plan: p.plan,
    rows: p.loaded ? p.rows : [],
    ...(p.loaded && p.tree !== undefined ? { tree: p.tree } : {}),
    ...grabOrNote(p)
  }
}

// ---- reading it back in the overlay window ---------------------------------------------------

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const str = (v: unknown): string | undefined => (typeof v === 'string' && v !== '' ? v : undefined)
const strs = (v: unknown): string[] => (Array.isArray(v) ? v.filter((s): s is string => typeof s === 'string') : [])
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? (v as unknown[]) : [])

function readMarks(v: unknown): QuestNodeMarks {
  if (!isObj(v)) return NO_MARKS
  const m: QuestNodeMarks = {
    needs: arr(v.needs).filter(isObj) as unknown as QuestNodeMarks['needs'],
    hurts: arr(v.hurts).filter(isObj) as unknown as QuestNodeMarks['hurts'],
    helps: arr(v.helps).filter(isObj) as unknown as QuestNodeMarks['helps']
  }
  const danger = str(v.danger)
  const note = str(v.note)
  return { ...m, ...(danger === undefined ? {} : { danger }), ...(note === undefined ? {} : { note }) }
}

function readBox(v: unknown): QuestDoneBox | null {
  if (!isObj(v)) return null
  const next = v.next === true || v.next === false ? v.next : null
  const keys = strs(v.keys)
  if (keys.length === 0) return null
  return { checked: v.checked === true, next, keys, disabled: v.disabled === true, label: str(v.label) ?? 'Done' }
}

const STATES = new Set(['ready', 'todo', 'done'])

function readRow(v: unknown): QuestOverlayRow | null {
  if (!isObj(v)) return null
  const key = str(v.key)
  const verb = str(v.verb)
  if (key === undefined || verb === undefined) return null
  const state = typeof v.state === 'string' && STATES.has(v.state) ? (v.state as QuestOverlayRow['state']) : 'todo'
  const lacks = arr(v.lacks)
    .filter((l): l is QuestLack => isObj(l) && typeof l.kind === 'string' && typeof l.label === 'string')
    // a step's words ("first: ...") only as words
    .map((l): QuestLack => {
      const { first, ...rest } = l
      return typeof first === 'string' ? l : rest
    })
  const row: QuestOverlayRow = { key, verb, quests: strs(v.quests), state, marks: readMarks(v.marks), lacks, box: readBox(v.box) }
  return withOptional(row, v)
}

/** The row's optional fields, each kept only as a value it can hold. */
function withOptional(row: QuestOverlayRow, v: Record<string, unknown>): QuestOverlayRow {
  for (const k of ['zone', 'count', 'inHand', 'npc', 'set', 'for', 'sayTo', 'at'] as const) {
    const t = str(v[k])
    if (t !== undefined) row[k] = t
  }
  if (v.short === true) row.short = true
  const zones = strs(v.zones).filter((z) => z !== '')
  if (zones.length > 0) row.zones = zones
  if (v.zonesMore === true) row.zonesMore = true
  const focus = readFocus(v.focus)
  if (focus !== undefined) row.focus = focus
  if (v.gone === true) row.gone = true
  const raid = strs(v.raid).filter((s) => s.trim() !== '')
  if (raid.length > 0) row.raid = raid
  if (typeof v.hops === 'number' && Number.isInteger(v.hops) && v.hops >= 0) row.hops = v.hops
  const way = readWay(v.way)
  if (way !== undefined) row.way = way
  return withSays(row, v)
}

/** The row's say lines, a follow-up's lead-in and the walkthrough's warnings, as sent. */
function withSays(row: QuestOverlayRow, v: Record<string, unknown>): QuestOverlayRow {
  const says = strs(v.says).filter((s) => s.trim() !== '')
  if (says.length > 0) row.says = says
  if (typeof v.after === 'string' && v.after.trim() !== '') row.after = v.after
  const warns = strs(v.warns).filter((s) => s.trim() !== '')
  if (warns.length > 0) row.warns = warns
  if (typeof v.waitShort === 'string' && v.waitShort.trim() !== '') row.waitShort = v.waitShort
  return row
}

/** The focus line, kept only whole: a verb, inputs each a label with a done flag (a broken one dropped). */
function readFocus(v: unknown): QuestOverlayFocus | undefined {
  if (!isObj(v)) return undefined
  const inVerb = str(v.inVerb)
  if (inVerb === undefined) return undefined
  const inputs = arr(v.inputs).flatMap((h) => (isObj(h) && str(h.label) !== undefined && typeof h.done === 'boolean' ? [{ label: h.label as string, done: h.done }] : []))
  const outputs = strs(v.outputs).filter((y) => y !== '')
  const outVerb = str(v.outVerb)
  const inHand = str(v.inHand)
  const tail = str(v.tail)
  const spawns = str(v.spawns)
  return {
    inVerb,
    inputs,
    ...(inHand === undefined ? {} : { inHand }),
    ...(tail === undefined ? {} : { tail }),
    ...(outVerb === undefined || outputs.length === 0 ? {} : { outVerb, outputs }),
    ...(spawns === undefined ? {} : { spawns })
  }
}

const WAY_FROM = new Set<string>(['step', 'giver', 'npc', 'spawner', 'source', 'log'])
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

/** A row's spot, kept only whole: a name, two numbers, a known source; a height only as a number, `via` only as a name. */
function readWay(v: unknown): QuestWay | undefined {
  if (!isObj(v)) return undefined
  const who = str(v.who)
  if (who === undefined || !finite(v.y) || !finite(v.x) || typeof v.from !== 'string' || !WAY_FROM.has(v.from)) return undefined
  const via = str(v.via)
  return { who, y: v.y, x: v.x, ...(finite(v.z) ? { z: v.z } : {}), from: v.from as QuestWay['from'], ...(via === undefined ? {} : { via }) }
}

const TREE_KINDS = new Set<string>(['quest', 'step', 'context', 'repeat'])
const NODE_STATES = new Set<string>(['done', 'held', 'met', 'ready', 'todo'])

/** The tree rows, each rebuilt rather than trusted; a row of a kind this build does not know is skipped. */
function readTree(raw: readonly unknown[]): QuestOverlayTreeRow[] {
  return raw.flatMap((v) => {
    const row = isObj(v) ? treeRowOf(v) : null
    return row === null ? [] : [row]
  })
}

const validLevel = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 12

function treeRowOf(v: Record<string, unknown>): QuestOverlayTreeRow | null {
  const key = str(v.key)
  const quest = str(v.quest)
  if (key === undefined || quest === undefined || typeof v.kind !== 'string' || !TREE_KINDS.has(v.kind) || !validLevel(v.level)) return null
  return treeExtras({ key, kind: v.kind as QuestOverlayTreeKind, level: v.level, quest }, v)
}

/** A tree row's optional fields, each kept only as a value it can hold. */
function treeExtras(row: QuestOverlayTreeRow, v: Record<string, unknown>): QuestOverlayTreeRow {
  const verb = str(v.verb)
  if (verb !== undefined) row.verb = verb
  if (typeof v.depth === 'number' && Number.isInteger(v.depth) && v.depth >= 0) row.depth = v.depth
  if (typeof v.state === 'string' && NODE_STATES.has(v.state)) row.state = v.state as QuestOverlayTreeRow['state']
  if (typeof v.done === 'number' && typeof v.total === 'number') Object.assign(row, { done: v.done, total: v.total })
  return row
}

/** What the main window last wrote; anything unreadable is the empty payload. */
export function parseQuestOverlay(raw: string | null): QuestOverlayPayload {
  if (raw === null || raw === '') return EMPTY_QUEST_OVERLAY
  try {
    const o: unknown = JSON.parse(raw)
    if (!isObj(o)) return EMPTY_QUEST_OVERLAY
    const rows = arr(o.rows)
      .map(readRow)
      .filter((r): r is QuestOverlayRow => r !== null)
    const tree = Array.isArray(o.tree) ? readTree(o.tree as unknown[]) : undefined
    return buildQuestOverlayPayload({ loaded: o.loaded === true, character: str(o.character), noCharacter: o.noCharacter === true, zone: str(o.zone), plan: typeof o.plan === 'number' ? o.plan : 0, rows, ...(tree === undefined ? {} : { tree }), grab: readQuestGrab(o.grab), logNote: str(o.logNote) })
  } catch {
    return EMPTY_QUEST_OVERLAY
  }
}

// ---- a tick asked for by the overlay ---------------------------------------------------------

export interface QuestOverlayTick {
  /** the row's node key */
  key: string
  /** what the overlay's Done box writes: true, null (clear a hand tick) or false (take a log mark back) */
  next: boolean | null
  /** a nonce, so a second click on the same row still fires a `storage` event */
  at: number
}

export function questOverlayTickRequest(row: Pick<QuestOverlayRow, 'key' | 'box'>, at: number): string | null {
  if (row.box === null || row.box.disabled) return null
  return JSON.stringify({ key: row.key, next: row.box.next, at })
}

export function parseQuestOverlayTick(raw: string | null): QuestOverlayTick | null {
  if (raw === null || raw === '') return null
  try {
    const o: unknown = JSON.parse(raw)
    if (!isObj(o)) return null
    const key = str(o.key)
    const next = o.next === true || o.next === false || o.next === null ? o.next : undefined
    if (key === undefined || next === undefined || typeof o.at !== 'number') return null
    return { key, next, at: o.at }
  } catch {
    return null
  }
}

/** The write a request asks for, or null when the row's own Done box no longer says the same thing
 *  (a second click that crossed an update, a row gone, a box now disabled). */
export function questOverlayTickWrite(req: QuestOverlayTick, rows: readonly QuestOverlayRow[]): { keys: string[]; next: boolean | null } | null {
  const box = rows.find((r) => r.key === req.key)?.box ?? null
  if (box === null || box.disabled || box.next !== req.next) return null
  return { keys: box.keys, next: box.next }
}
