/**
 * The quest review's files and inputs (plan Q4 revised): the scratch folders under
 * `scripts/sources/cache/quest-review/` (gitignored), the run state that carries one run from
 * `prepare` to `collect`, the corpus (committed data + the quest cache, the rule-read details
 * rebuilt fresh so overrides never feed back into `rulesHash`), and the ledger. No network.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync, appendFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import type { QuestEntry } from '../../src/shared/types'
import type { QuestDetail, QuestDetailIndex } from '../../src/shared/quests/types'
import { findItem } from './questItemPack'
import { buildQuestPack, detailNames, ITEM_WHERE_FILE, nameIndexes, nearNames } from './questPack'
import type { NameIndexes, NearName } from './questPack'
import type { ItemWhereFile } from './questItemWhere'
import { questWikitext, readQuestPackInputs } from './questPackInputs'
import type { QuestPackInputs } from './questPackInputs'
import { rulesHash } from './questReviewCompare'
import type { Difference } from './questReviewCompare'
import type { PageContext } from './questReviewDecide'
import { checkWitness } from './questReviewSchema'
import type { ReadingFields, Witness } from './questReviewSchema'
import { namesIn } from './questReviewValidate'
import type { ReviewEra } from './questReviewSelect'
import type { QuestReview } from './questReviewStore'
import { linkTargets } from './questPage'

export const WORK_DIR = 'scripts/sources/cache/quest-review'
export const LEDGER_FILE = 'docs/community/ai-usage/ledger.jsonl'
export const READER_BRIEF = 'scripts/sources/quest-review/READER.md'
export const JUDGE_BRIEF = 'scripts/sources/quest-review/JUDGE.md'

export function workPaths(root: string): Record<'base' | 'todo' | 'out' | 'judge' | 'final' | 'witness' | 'run', string> {
  const base = join(root, WORK_DIR)
  return { base, todo: join(base, 'todo'), out: join(base, 'out'), judge: join(base, 'judge'), final: join(base, 'final'), witness: join(base, 'witness'), run: join(base, 'run.json') }
}

export const pageFile = (dir: string, pageid: number): string => join(dir, `${String(pageid)}.json`)

/** Empty the run's folders (never `witness/`, which the log export fills). */
export function clearScratch(root: string): void {
  const p = workPaths(root)
  for (const dir of [p.todo, p.out, p.judge, p.final]) rmSync(dir, { recursive: true, force: true })
  rmSync(p.run, { force: true })
}

/**
 * A subagent work file as text: valid JSON, one short line per value and the page text one line per
 * list entry. A work file on ONE line cannot be read in parts: a reader given a 66 KB file saw its
 * first 52 KB and never the end of the page (2026-12-02, Qeynos Badge Quests).
 */
export function workFileText(value: Record<string, unknown>): string {
  const v = { ...value }
  if (typeof v.wikitext === 'string') v.wikitext = v.wikitext.split(/\r?\n/)
  return `${JSON.stringify(v, null, 1)}\n`
}

/** Writes a subagent work file (`workFileText`). Returns the bytes. */
export function writeWorkFile(path: string, value: Record<string, unknown>): number {
  mkdirSync(dirname(path), { recursive: true })
  const text = workFileText(value)
  writeFileSync(path, text, 'utf8')
  return Buffer.byteLength(text)
}

/** Writes `value`; `compact` for the subagents' work files (every byte is an input token). Returns the bytes. */
export function writeJson(path: string, value: unknown, compact = false): number {
  mkdirSync(dirname(path), { recursive: true })
  const text = `${compact ? JSON.stringify(value) : JSON.stringify(value, null, 2)}\n`
  writeFileSync(path, text, 'utf8')
  return Buffer.byteLength(text)
}

const withoutBom = (t: string): string => (t.charCodeAt(0) === 0xfeff ? t.slice(1) : t)

/** JSON from a file, or the reason it could not be read. */
export function readJsonFile(path: string): { ok: true; value: unknown } | { ok: false; why: string } {
  if (!existsSync(path)) return { ok: false, why: 'no output file' }
  try {
    return { ok: true, value: JSON.parse(withoutBom(readFileSync(path, 'utf8'))) as unknown }
  } catch (e) {
    return { ok: false, why: `not JSON (${(e as Error).message.slice(0, 80)})` }
  }
}

export const jsonFiles = (dir: string): string[] => (existsSync(dir) ? readdirSync(dir).filter((n) => /^\d+\.json$/.test(n)).sort() : [])

// ---- the run state ----------------------------------------------------------------------------

export interface RunPage {
  page: string
  pageid: number
  pageRev: number
  rulesHash: string
  era: ReviewEra
  signals: string[]
  why: string[]
  audit: boolean
  /** the stored reading is compared again; no reader */
  reused: boolean
  inNotes: boolean
  trimmedBytes: number
  fullBytes: number
}

export interface RunJudge {
  pageid: number
  differences: Difference[]
  readingOk: boolean
}

export interface RunFlag {
  page: string
  pageid: number
  why: string
}

export interface RunBudget {
  readers: number
  batches: number
  fileBytes: number
  tokens: number
  wikitextBytes: number
  fullWikitextBytes: number
  fullTokens: number
}

export interface RunState {
  createdAt: string
  eras: ReviewEra[]
  seed: string
  auditAsked: number
  pages: RunPage[]
  stamps: RunPage[]
  recheck: string[]
  /** owner or log overrides `prepare --recheck` read again: `collect` replaces them (a stored run from before has none) */
  rechecked?: string[]
  signalCounts: Record<string, number>
  budget: RunBudget
  decided: QuestReview[]
  judge: RunJudge[]
  flagged: RunFlag[]
  /** audit pages whose reading differed: the patterns a need signal missed */
  auditDiffs: { page: string; differences: string[] }[]
  compared: boolean
}

export function readRun(root: string): RunState | null {
  const r = readJsonFile(workPaths(root).run)
  return r.ok ? (r.value as RunState) : null
}

export function writeRun(root: string, run: RunState): void {
  writeJson(workPaths(root).run, run)
}

// ---- the corpus -------------------------------------------------------------------------------

export interface Corpus {
  /** where the committed data is read from */
  root: string
  /** where the review store and the scratch folders are (the same checkout, or a test's temp folder) */
  work: string
  inputs: QuestPackInputs
  /** rule-read details, no review applied */
  rules: QuestDetailIndex
  quests: Map<string, QuestEntry>
  idOf: Map<string, number>
  titleOf: Map<number, string>
  /** the ingredients of an item's recipes (items.json), [] when it has none */
  ingredientsOf: (name: string) => string[]
}

export function loadCorpus(root: string): Corpus {
  const inputs = readQuestPackInputs(root)
  const where = JSON.parse(readFileSync(join(root, ITEM_WHERE_FILE), 'utf8')) as ItemWhereFile
  // the rules as the page states them: no gate named by questGateFaction.ts (a reader would only echo it),
  // names as the page spells them (a reading writes them so), the rules' own misspellings in `spellings`, no spawn
  // notes (questSpawnNotes.ts: a rule step's note would change what a reading's warn is compared with)
  const rules = buildQuestPack(inputs, where, [], { nameGates: false, fixSpellings: false, spawnNotes: false, statedCounts: false }).details
  const idOf = new Map(inputs.members.map((m) => [m.title, m.pageid]))
  const ingredientsOf = (name: string): string[] => (findItem(inputs.items, inputs.names, name)?.craftedBy ?? []).flatMap((r) => r.ingredients.map((i) => i.name))
  return { root, work: root, inputs, rules, quests: new Map(inputs.quests.map((q) => [q.page, q])), idOf, titleOf: new Map(inputs.members.map((m) => [m.pageid, m.title])), ingredientsOf }
}

export const revOf = (c: Corpus, pageid: number): number | undefined => c.inputs.revs[String(pageid)]

export function readWitness(root: string, pageid: number): Witness | undefined {
  const r = readJsonFile(pageFile(workPaths(root).witness, pageid))
  if (!r.ok) return undefined
  const w = checkWitness(r.value)
  if (!w.ok) console.error(`quest-review: witness ${String(pageid)}.json ignored: ${w.faults.slice(0, 3).join('; ')}`)
  return w.ok ? w.value : undefined
}

/** Everything a decision about one page needs, or the reason there is none. */
export function pageContext(c: Corpus, page: string, extra: { signals: readonly string[]; audit: boolean; today: string }): PageContext | string {
  const pageid = c.idOf.get(page)
  const catalog = c.quests.get(page)
  if (pageid === undefined || !catalog) return `"${page}" is no quest page of the catalog`
  const wikitext = questWikitext(c.root, pageid)
  const rev = revOf(c, pageid)
  if (wikitext === null || rev === undefined) return `"${page}" is not in the quest cache`
  const rules = c.rules[page] ?? {}
  return { page, pageid, pageRev: rev, rulesHash: rulesHash(rules), rules, catalog, wikitext, names: c.inputs.names, indexes: corpusIndexes(c), witness: readWitness(c.work, pageid), ...extra }
}

/** The catalog entry as a subagent needs it: names only, no faction amounts or class lists. */
export function catalogView(q: QuestEntry): Record<string, unknown> {
  const v: Record<string, unknown> = { page: q.page, giver: q.giver, startZone: q.startZone, relatedNpcs: q.relatedNpcs, relatedZones: q.relatedZones, requiredItems: q.requiredItems, rewards: q.rewards?.map((r) => r.name) }
  return Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined))
}

/** The rules' reading in the reader's own shape (no ids, positions, checklist copy or say lines). */
export function rulesView(d: QuestDetail): Record<string, unknown> {
  // A kill's hits from our mob data are not on the page: the reader must not copy them (D14).
  const steps = d.steps?.map(({ id: _i, order: _o, loc: _l, container: _c, factions, ...s }) => {
    const own = factions?.filter((f) => f.from !== 'mob')
    return own?.length ? { ...s, factions: own } : s
  })
  const v: Record<string, unknown> = { stepsFrom: d.stepsFrom, steps, handIns: d.handIns, factionGates: d.factionGates, prereqQuests: d.prereqQuests, giverLoc: d.giverLoc }
  return Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined))
}

const INDEXES = new WeakMap<Corpus, NameIndexes>()

/** questResolve.ts's tables of the corpus's data, built once a corpus. */
export function corpusIndexes(c: Corpus): NameIndexes {
  const ix = INDEXES.get(c) ?? nameIndexes(c.inputs)
  INDEXES.set(c, ix)
  return ix
}

/**
 * The work file's `near` (READER.md `spellings`): the names the rules read, the infobox's, the page links and the names
 * the page's stored review wrote (a reader copies a slip from the page's prose: "Seamus Felligan") that
 * our data does not know, each with the records questResolve.ts `NameIndex.near` finds close to it.
 * Absent when there are none.
 */
export function nearView(c: Corpus, ctx: Pick<PageContext, 'rules' | 'wikitext' | 'catalog'>, prior?: QuestReview): NearName[] | undefined {
  const { rules, wikitext, catalog: q } = ctx
  const infobox = [
    ...[q.giver, ...(q.relatedNpcs ?? [])].map((name) => ({ kind: 'npc' as const, name })),
    ...[q.startZone, ...(q.relatedZones ?? [])].map((name) => ({ kind: 'zone' as const, name })),
    ...[...(q.requiredItems ?? []), ...(q.rewards ?? []).map((r) => r.name)].map((name) => ({ kind: 'item' as const, name }))
  ].filter((n): n is { kind: NearName['kind']; name: string } => n.name !== undefined && n.name.trim() !== '')
  const stored = [prior?.override, prior?.reading].flatMap((f) => (f ? namesIn(f as ReadingFields) : [])).filter((n): n is { kind: NearName['kind']; name: string } => n.kind === 'item' || n.kind === 'npc' || n.kind === 'zone')
  const near = nearNames(corpusIndexes(c), c.inputs, [...detailNames(rules), ...infobox, ...stored, ...linkTargets(wikitext).map((name) => ({ name }))])
  return near.length > 0 ? near : undefined
}

export const editLink =(page: string): string => `https://eqlwiki.com/index.php?title=${encodeURIComponent(page.trim().replace(/ /g, '_'))}&action=edit`

export const today = (): string => new Date().toISOString().slice(0, 10)

export function appendLedger(root: string, line: Record<string, unknown>): void {
  const path = join(root, LEDGER_FILE)
  mkdirSync(dirname(path), { recursive: true })
  appendFileSync(path, `${JSON.stringify(line)}\n`, 'utf8')
}
