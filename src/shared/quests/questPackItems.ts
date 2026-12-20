// shared/quests/questPackItems.ts — questItems.json and questNpcs.json in their shipped form, and back
// (questPackCodec.ts). PURE.
//
// Items: the item names (the records' own first, in record order, then the ingredients that are no
// record), NPC, zone and quest-page tables, and `words` for the short strings that repeat
// (tradeskills, containers, levels, flags, row notes). What a tuple does NOT hold: `usedBy`, which
// the loader derives from the quests (questPackCodec.ts `usedByOf`).
//
// NPCs: the names in record order, zone and faction tables, `words` for class and level.

import type { Cell } from './questPackCells'
import { enumOf, extrasIn, extrasOf, list, nameOf, namesOf, NameTable, num, packLoc, packNeeds, record, str, trimmed, unpackLoc, unpackNeeds } from './questPackCells'
import type { DropWitness } from '../itemSources'
import { QUEST_ITEM_SOURCE_ORDER } from './types'
import type { QuestItemIndex, QuestItemInfo, QuestItemRecipe, QuestItemSourceKind, QuestItemSourceRow, QuestNpcIndex, QuestNpcInfo } from './types'

export interface PackedItems {
  v: 1
  k: 'items'
  /** the records' names, then the other items they name */
  items: string[]
  npcs: string[]
  zones: string[]
  quests: string[]
  words: string[]
  /** one tuple a record: see `packItem` */
  r: Cell[][]
}

export interface PackedNpcs {
  v: 1
  k: 'npcs'
  npcs: string[]
  zones: string[]
  factions: string[]
  words: string[]
  /** one tuple a record: see `packNpc` */
  r: Cell[][]
}

const SOURCE = enumOf<QuestItemSourceKind>(QUEST_ITEM_SOURCE_ORDER)
const WITNESS = enumOf<DropWitness>(['both', 'itemPage', 'mobPage'])
const ITEM_KEYS = new Set(['sources', 'counts', 'recipe', 'usedBy', 'noPage', 'flags', 'page', 'realName'])
const NPC_KEYS = new Set(['zones', 'level', 'loc', 'class', 'factions', 'noPage', 'page'])

interface ItemTables {
  items: NameTable
  npcs: NameTable
  zones: NameTable
  quests: NameTable
  words: NameTable
}

type ItemNames = Record<keyof ItemTables, readonly string[]>

/** Which table a row's `from` is in: a quest page, a tradeskill, or a mob. */
function fromTable<T>(kind: QuestItemSourceKind | undefined, t: { quests: T; words: T; npcs: T }): T {
  if (kind === 'questReward') return t.quests
  return kind === 'crafted' ? t.words : t.npcs
}

// ---- items: pack -------------------------------------------------------------------------------

/** `[kind, from, zone, level, loc, detail, outOfEra, witness, eraTag, zones]`. */
function packRow(r: QuestItemSourceRow, t: ItemTables): Cell[] {
  return trimmed([SOURCE.id(r.kind), fromTable(r.kind, t).id(r.from), t.zones.id(r.zone), t.words.id(r.level), packLoc(r.loc), t.words.id(r.detail), r.outOfEra ? 1 : 0, WITNESS.id(r.witness), t.words.id(r.eraTag), t.zones.idsOf(r.zones)])
}

/** `[tradeskill, container, trivial, ingredients]`. */
function packRecipe(r: QuestItemRecipe | undefined, t: ItemTables): Cell {
  if (r === undefined) return 0
  return [t.words.id(r.tradeskill), t.words.id(r.container), r.trivial ?? null, packNeeds(r.ingredients, t.items)]
}

/** A kind's total as `kind, n`, flat. */
function packCounts(counts: QuestItemInfo['counts']): Cell {
  if (counts === undefined) return 0
  return QUEST_ITEM_SOURCE_ORDER.flatMap((kind) => (counts[kind] === undefined ? [] : [SOURCE.id(kind), counts[kind]]))
}

/** `[sources, counts, recipe, flags, noPage, page, realName, extras]`. */
function packItem(info: QuestItemInfo, t: ItemTables): Cell[] {
  return trimmed([info.sources.map((r) => packRow(r, t)), packCounts(info.counts), packRecipe(info.recipe, t), t.words.idsOf(info.flags), info.noPage ? 1 : 0, info.page ?? 0, info.realName ? 1 : 0, extrasOf(info, ITEM_KEYS)])
}

/** questItems.json, with or without `usedBy`, as its shipped form. */
export function packItems(items: QuestItemIndex): PackedItems {
  const names = Object.keys(items)
  const t: ItemTables = { items: new NameTable(names), npcs: new NameTable(), zones: new NameTable(), quests: new NameTable(), words: new NameTable() }
  const r = names.map((name) => packItem(items[name], t))
  return { v: 1, k: 'items', items: t.items.names, npcs: t.npcs.names, zones: t.zones.names, quests: t.quests.names, words: t.words.names, r }
}

// ---- items: unpack -----------------------------------------------------------------------------

function unpackRow(c: Cell, n: ItemNames): QuestItemSourceRow {
  const r = list(c) ?? []
  const kind = SOURCE.word(r[0])
  return record<QuestItemSourceRow>([
    ['kind', kind ?? 'dropped'],
    ['from', nameOf(fromTable(kind, n), r[1])],
    ['zone', nameOf(n.zones, r[2])],
    ['level', nameOf(n.words, r[3])],
    ['loc', unpackLoc(r[4])],
    ['detail', nameOf(n.words, r[5])],
    ['outOfEra', r[6] === 1 ? true : undefined],
    ['witness', WITNESS.word(r[7])],
    ['eraTag', nameOf(n.words, r[8])],
    ['zones', namesOf(n.zones, r[9])]
  ])
}

function unpackRecipe(c: Cell | undefined, n: ItemNames): QuestItemRecipe | undefined {
  const r = list(c)
  if (!r) return undefined
  return record<QuestItemRecipe>([
    ['tradeskill', nameOf(n.words, r[0])],
    ['container', nameOf(n.words, r[1])],
    ['trivial', num(r[2])],
    ['ingredients', unpackNeeds(r[3], n.items) ?? []]
  ])
}

function unpackCounts(c: Cell | undefined): QuestItemInfo['counts'] {
  const flat = list(c)
  if (!flat) return undefined
  const out: NonNullable<QuestItemInfo['counts']> = {}
  for (let i = 0; i + 1 < flat.length; i += 2) {
    const kind = SOURCE.word(flat[i])
    if (kind !== undefined) out[kind] = num(flat[i + 1])
  }
  return out
}

function unpackItem(r: readonly Cell[], n: ItemNames): QuestItemInfo {
  return {
    ...record<QuestItemInfo>([
      ['sources', (list(r[0]) ?? []).map((row) => unpackRow(row, n))],
      ['counts', unpackCounts(r[1])],
      ['recipe', unpackRecipe(r[2], n)],
      ['noPage', r[4] === 1 ? true : undefined],
      ['flags', namesOf(n.words, r[3])],
      ['page', str(r[5])],
      ['realName', r[6] === 1 ? true : undefined]
    ]),
    ...extrasIn(r[7])
  }
}

/** The shipped form back as the committed file's shape (no `usedBy`). */
export function unpackItems(p: PackedItems): QuestItemIndex {
  const out: QuestItemIndex = {}
  p.r.forEach((tuple, i) => {
    out[p.items[i]] = unpackItem(tuple, p)
  })
  return out
}

// ---- NPCs --------------------------------------------------------------------------------------

/** questNpcs.json as its shipped form. A tuple is `[zones, level, loc, class, factions, noPage, page, extras]`. */
export function packNpcs(npcs: QuestNpcIndex): PackedNpcs {
  const names = Object.keys(npcs)
  const zones = new NameTable()
  const factions = new NameTable()
  const words = new NameTable()
  const r = names.map((name) => {
    const n = npcs[name]
    return trimmed([zones.idsOf(n.zones), words.id(n.level), packLoc(n.loc), words.id(n.class), factions.idsOf(n.factions), n.noPage ? 1 : 0, n.page ?? 0, extrasOf(n, NPC_KEYS)])
  })
  return { v: 1, k: 'npcs', npcs: names, zones: zones.names, factions: factions.names, words: words.names, r }
}

export function unpackNpcs(p: PackedNpcs): QuestNpcIndex {
  const out: QuestNpcIndex = {}
  p.r.forEach((r, i) => {
    out[p.npcs[i]] = {
      ...record<QuestNpcInfo>([
        ['zones', namesOf(p.zones, r[0])],
        ['level', nameOf(p.words, r[1])],
        ['loc', unpackLoc(r[2])],
        ['class', nameOf(p.words, r[3])],
        ['factions', namesOf(p.factions, r[4])],
        ['noPage', r[5] === 1 ? true : undefined],
        ['page', str(r[6])]
      ]),
      ...extrasIn(r[7])
    }
  })
  return out
}
