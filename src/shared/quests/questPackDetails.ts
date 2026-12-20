// shared/quests/questPackDetails.ts — questDetails.json in its shipped form, and back (questPackCodec.ts). PURE.
//
// Tables: item, NPC, zone, faction and part names, and quest pages (the records' own pages first, in
// record order, so record `i` is the quest `quests[i]`). One tuple a quest, positions below. What a
// tuple does NOT hold: a step's `order`, and its `id` where the loader derives the same one
// (questStepId.ts). An id the rule would not give has its own slot.
//
// A step's text is stored once: where it is one of the quest's own checklist lines, the step holds
// that line's position (from 1) instead of the words.

import type { Cell } from './questPackCells'
import { enumOf, extrasIn, extrasOf, list, nameOf, namesOf, NameTable, num, packLoc, packNeeds, record, str, trimmed, unpackLoc, unpackNeeds } from './questPackCells'
import { stepIdsOf } from './questStepId'
import type { QuestDetail, QuestFactionGate, QuestSayLine, QuestStep, QuestStepFaction, QuestStepKind, QuestStepsFrom } from './types'

/** A step as the committed file holds it: `order` is its position, `id` is derived at load unless the file states one. */
export type SlimQuestStep = Omit<QuestStep, 'id' | 'order'> & Partial<Pick<QuestStep, 'id' | 'order'>>
export type SlimQuestDetail = Omit<QuestDetail, 'steps'> & { steps?: SlimQuestStep[] }
export type SlimQuestDetailIndex = Record<string, SlimQuestDetail>

export interface PackedDetails {
  v: 1
  k: 'details'
  items: string[]
  npcs: string[]
  zones: string[]
  factions: string[]
  parts: string[]
  /** the records' pages, then the other pages they name */
  quests: string[]
  /** one tuple a record: see `packDetail` */
  d: Cell[][]
}

const KINDS = enumOf<QuestStepKind>(['talk', 'give', 'kill', 'loot', 'get', 'buy', 'craft', 'faction', 'travel', 'other'])
const FROM = enumOf<QuestStepsFrom>(['checklist', 'walkthrough', 'ai'])
const STANDINGS = enumOf<string>(['Ally', 'Warmly', 'Kindly', 'Amiable', 'Indifferent', 'Apprehensive', 'Dubious', 'Threatening', 'Scowls'])

const EPIC = 1
const UNSOLVED = 2
const PARTIAL = 4
const OPTIONS = 8
const OPTIONAL = 1
const UP = 1
const DOWN = 2
const FROM_MOB = 1

const DETAIL_KEYS = new Set(['pageId', 'pageRev', 'epic', 'giverLoc', 'sayLines', 'keywords', 'factionGates', 'steps', 'stepsFrom', 'handIns', 'mentioned', 'checklist', 'prereqQuests', 'unsolved', 'stepsPartial', 'wikiDeleted', 'options'])
const STEP_KEYS = new Set(['id', 'order', 'part', 'group', 'optional', 'kind', 'text', 'npc', 'zone', 'loc', 'gives', 'receives', 'needs', 'gate', 'say', 'coin', 'container', 'factions', 'warn', 'note', 'role'])
/** `QuestStep.role` (an AI reading's label for a line with nothing to link) */
const ROLES = enumOf<NonNullable<QuestStep['role']>>(['action', 'advice'])
/** `QuestFactionGate.factionFrom` (a faction the pack named for a gate whose line names none) */
const GATE_FROM = enumOf<NonNullable<QuestFactionGate['factionFrom']>>(['page', 'npc'])

interface Tables {
  items: NameTable
  npcs: NameTable
  zones: NameTable
  factions: NameTable
  parts: NameTable
  quests: NameTable
}

type Names = Record<keyof Tables, readonly string[]>

// ---- pack --------------------------------------------------------------------------------------

/** `[standing, text, faction, factionFrom, factionNpc]`. */
function packGate(g: QuestFactionGate | undefined, t: Tables): Cell {
  return g === undefined ? 0 : trimmed([STANDINGS.id(g.standing), g.text, t.factions.id(g.faction), GATE_FROM.id(g.factionFrom), t.npcs.id(g.factionNpc)])
}

/** `[faction, 1 up | 2 down, amount, 1 from the mob]`; the amount `null` when unstated. */
const packFaction = (f: QuestStepFaction, t: Tables): Cell => trimmed([t.factions.id(f.faction), f.up ? UP : DOWN, f.amount ?? null, f.from === 'mob' ? FROM_MOB : 0])

/** `[npc, say, reply, gave, lead, go, warn, giveWarn, near, wait, left, greet]`. */
const packSay = (s: QuestSayLine, t: Tables): Cell => trimmed([t.npcs.id(s.npc), s.say, s.reply ?? 0, s.gave ?? 0, s.lead ?? 0, s.go ?? 0, s.warn ?? 0, s.giveWarn ?? 0, s.near ?? 0, s.wait ?? 0, s.left ?? 0, s.greet ?? 0])

/**
 * `[kind, text, part, npc, gives, receives, needs, zone, flags, gate, say, coin, container, loc,
 * group, id, factions, warn, note, role, extras]`. `text` is a position in `lines`, counted from 1, when the step is that
 * checklist line. `id` is held only when it is not `derived`, the id the loader's rule gives.
 */
function packStep(s: SlimQuestStep, t: Tables, lines: ReadonlyMap<string, number>, derived: string): Cell[] {
  return trimmed([
    KINDS.id(s.kind),
    lines.get(s.text) ?? s.text,
    t.parts.id(s.part),
    t.npcs.id(s.npc),
    packNeeds(s.gives, t.items),
    t.items.idsOf(s.receives),
    packNeeds(s.needs, t.items),
    t.zones.id(s.zone),
    s.optional ? OPTIONAL : 0,
    packGate(s.gate, t),
    s.say ?? 0,
    s.coin ?? 0,
    t.items.id(s.container),
    packLoc(s.loc),
    s.group ?? null,
    s.id === undefined || s.id === derived ? 0 : s.id,
    s.factions?.map((f) => packFaction(f, t)) ?? 0,
    s.warn ?? 0,
    s.note ?? 0,
    ROLES.id(s.role),
    extrasOf(s, STEP_KEYS)
  ])
}

/** A quest's steps, each against the quest's own checklist lines and the id the loader's rule gives it. */
function packSteps(d: SlimQuestDetail, t: Tables): Cell {
  if (d.steps === undefined) return 0
  const lines = new Map((d.checklist ?? []).map(([, text], i): [string, number] => [text, i + 1]))
  const derived = stepIdsOf(d.steps.map(({ id: _id, ...step }) => step))
  return d.steps.map((s, i) => packStep(s, t, lines, derived[i]))
}

const flagsOf = (d: SlimQuestDetail): number => (d.epic ? EPIC : 0) | (d.unsolved ? UNSOLVED : 0) | (d.stepsPartial ? PARTIAL : 0) | (d.options ? OPTIONS : 0)

/**
 * `[pageId, pageRev, flags, stepsFrom, giverLoc, sayLines, keywords, factionGates, steps, handIns,
 * mentioned, checklist, prereqQuests, wikiDeleted, extras]`. The checklist is flat: depth, text, depth, text.
 */
function packDetail(d: SlimQuestDetail, t: Tables): Cell[] {
  return trimmed([
    d.pageId ?? null,
    d.pageRev ?? null,
    flagsOf(d),
    FROM.id(d.stepsFrom),
    packLoc(d.giverLoc),
    d.sayLines?.map((s) => packSay(s, t)) ?? 0,
    d.keywords ?? 0,
    d.factionGates?.map((g) => packGate(g, t)) ?? 0,
    packSteps(d, t),
    packNeeds(d.handIns, t.items),
    t.items.idsOf(d.mentioned),
    d.checklist?.flatMap(([depth, text]): Cell[] => [depth, text]) ?? 0,
    t.quests.idsOf(d.prereqQuests),
    d.wikiDeleted ?? 0,
    extrasOf(d, DETAIL_KEYS)
  ])
}

/** questDetails.json, slim or full, as its shipped form. */
export function packDetails(details: SlimQuestDetailIndex): PackedDetails {
  const pages = Object.keys(details)
  const t: Tables = { items: new NameTable(), npcs: new NameTable(), zones: new NameTable(), factions: new NameTable(), parts: new NameTable(), quests: new NameTable(pages) }
  const d = pages.map((page) => packDetail(details[page], t))
  return { v: 1, k: 'details', items: t.items.names, npcs: t.npcs.names, zones: t.zones.names, factions: t.factions.names, parts: t.parts.names, quests: t.quests.names, d }
}

// ---- unpack ------------------------------------------------------------------------------------

function unpackGate(c: Cell | undefined, n: Names): QuestFactionGate | undefined {
  const g = list(c)
  if (!g) return undefined
  return record<QuestFactionGate>([
    ['faction', nameOf(n.factions, g[2])],
    ['standing', STANDINGS.word(g[0]) ?? ''],
    ['text', str(g[1]) ?? ''],
    ['factionFrom', GATE_FROM.word(g[3])],
    ['factionNpc', nameOf(n.npcs, g[4])]
  ])
}

function unpackFaction(c: Cell, n: Names): QuestStepFaction {
  const f = list(c) ?? []
  return record<QuestStepFaction>([
    ['faction', nameOf(n.factions, f[0]) ?? ''],
    ['up', f[1] === UP],
    ['amount', num(f[2])],
    ['from', f[3] === FROM_MOB ? 'mob' : undefined]
  ])
}

function unpackSay(c: Cell, n: Names): QuestSayLine {
  const s = list(c) ?? []
  return record<QuestSayLine>([
    ['npc', nameOf(n.npcs, s[0])],
    ['say', str(s[1]) ?? ''],
    ['reply', str(s[2])],
    ['gave', str(s[3])],
    ['lead', list(s[4])?.flatMap((x) => (typeof x === 'string' ? [x] : []))],
    ['go', str(s[5])],
    ['warn', list(s[6])?.flatMap((x) => (typeof x === 'string' ? [x] : []))],
    ['giveWarn', list(s[7])?.flatMap((x) => (typeof x === 'string' ? [x] : []))],
    ['near', list(s[8])?.flatMap((x) => (typeof x === 'string' ? [x] : []))],
    ['wait', list(s[9])?.flatMap((x) => (typeof x === 'string' ? [x] : []))],
    ['left', list(s[10])?.flatMap((x) => (typeof x === 'string' ? [x] : []))],
    ['greet', str(s[11])]
  ])
}

function unpackStep(c: Cell, n: Names, lines: readonly string[]): SlimQuestStep {
  const s = list(c) ?? []
  const text = typeof s[1] === 'number' ? lines[s[1] - 1] : str(s[1])
  return {
    ...record<SlimQuestStep>([
      ['id', str(s[15])],
      ['part', nameOf(n.parts, s[2])],
      ['group', num(s[14])],
      ['optional', s[8] === OPTIONAL ? true : undefined],
      ['kind', KINDS.word(s[0]) ?? 'other'],
      ['text', text ?? ''],
      ['npc', nameOf(n.npcs, s[3])],
      ['zone', nameOf(n.zones, s[7])],
      ['loc', unpackLoc(s[13])],
      ['gives', unpackNeeds(s[4], n.items)],
      ['receives', namesOf(n.items, s[5])],
      ['needs', unpackNeeds(s[6], n.items)],
      ['gate', unpackGate(s[9], n)],
      ['say', str(s[10])],
      ['coin', str(s[11])],
      ['container', nameOf(n.items, s[12])],
      ['factions', list(s[16])?.map((f) => unpackFaction(f, n))],
      ['warn', str(s[17])],
      ['note', str(s[18])],
      ['role', ROLES.word(s[19])]
    ]),
    ...extrasIn(s[20])
  }
}

/** The flat checklist as its [depth, text] pairs. */
function unpackChecklist(c: Cell | undefined): [number, string][] | undefined {
  const flat = list(c)
  if (!flat) return undefined
  const out: [number, string][] = []
  for (let i = 0; i + 1 < flat.length; i += 2) out.push([num(flat[i]) ?? 1, str(flat[i + 1]) ?? ''])
  return out
}

const flag = (c: Cell | undefined, bit: number): true | undefined => (((num(c) ?? 0) & bit) !== 0 ? true : undefined)

function unpackDetail(d: readonly Cell[], n: Names): SlimQuestDetail {
  const checklist = unpackChecklist(d[11])
  const lines = (checklist ?? []).map(([, text]) => text)
  return {
    ...record<SlimQuestDetail>([
      ['pageId', num(d[0])],
      ['pageRev', num(d[1])],
      ['epic', flag(d[2], EPIC)],
      ['giverLoc', unpackLoc(d[4])],
      ['sayLines', list(d[5])?.map((s) => unpackSay(s, n))],
      ['keywords', list(d[6])?.map((k) => str(k) ?? '')],
      ['factionGates', list(d[7])?.map((g) => unpackGate(g, n) ?? { standing: '', text: '' })],
      ['steps', list(d[8])?.map((s) => unpackStep(s, n, lines))],
      ['stepsFrom', FROM.word(d[3])],
      ['handIns', unpackNeeds(d[9], n.items)],
      ['mentioned', namesOf(n.items, d[10])],
      ['checklist', checklist],
      ['prereqQuests', namesOf(n.quests, d[12])],
      ['unsolved', flag(d[2], UNSOLVED)],
      ['stepsPartial', flag(d[2], PARTIAL)],
      ['options', flag(d[2], OPTIONS)],
      ['wikiDeleted', str(d[13])]
    ]),
    ...extrasIn(d[14])
  }
}

/** The shipped form back as the committed file's shape (steps without `order`, and without the ids the loader derives). */
export function unpackDetails(p: PackedDetails): SlimQuestDetailIndex {
  const out: SlimQuestDetailIndex = {}
  p.d.forEach((tuple, i) => {
    out[p.quests[i]] = unpackDetail(tuple, p)
  })
  return out
}
