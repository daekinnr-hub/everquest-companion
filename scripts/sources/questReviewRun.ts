/**
 * `prepare` and `compare`, the first two stages of a quest review run (plan Q4 revised, F4.2,
 * D18). No model is called here: `prepare` writes the work files the coordinating agent hands to
 * Haiku readers; `compare` checks what they wrote and writes the judge files for Sonnet. Nothing
 * here writes the committed store: `collect` (questReviewCollect.ts) does, so an interrupted run
 * leaves the data as it was.
 */
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { linkTargets, dedupe } from './questPage'
import { pageLineEdits } from './questPageEdits'
import { carriedRuling, decideReading, diffLines } from './questReviewDecide'
import type { PageContext } from './questReviewDecide'
import { JUDGE_CAPS, READER_CAPS, auditSize, makeBatches, needRank, planPage, reviewEraOf, seededShuffle, tokensOf } from './questReviewSelect'
import type { Batch, BatchItem, ReviewEra } from './questReviewSelect'
import { needSignals, pageChangedWhy } from './questReviewSignals'
import { isHandOrLog, readQuestReviews, readReview } from './questReviewStore'
import type { QuestReview } from './questReviewStore'
import { trimForReader } from './questReviewTrim'
import { questHiddenByDefault } from '../../src/shared/quests/questWikiDeleted'
import { JUDGE_BRIEF, READER_BRIEF, catalogView, editLink, loadCorpus, nearView, pageContext, pageFile, readJsonFile, readRun, revOf, rulesView, today, workPaths, writeJson, writeRun, writeWorkFile } from './questReviewWork'
import type { Corpus, RunPage, RunState } from './questReviewWork'

export interface PrepareOptions {
  eras: ReviewEra[]
  /** titles or pageids: read whatever their era, signal or review */
  pages?: string[]
  limit?: number
  audit: number
  seed: string
  /**
   * `--recheck` (2026-12-13, owner: after a delta read the overrides again): an owner or log override whose page
   * moved, or one named with `--pages`, is read again like a page with no review; `collect` replaces it and says so.
   */
  recheck?: boolean
}

export interface Sorted {
  read: RunPage[]
  reuse: RunPage[]
  stamp: RunPage[]
  recheck: string[]
  current: number
  skipped: string[]
  /** pages whose {{Delete}} tag gives a reason (hidden on screen by default) that would go to a reader: left unread unless `--pages` names them */
  wikiDeleted: string[]
}

function resolvePages(c: Corpus, names: readonly string[]): { pages: string[]; unknown: string[] } {
  const pages: string[] = []
  const unknown: string[] = []
  for (const n of names.map((x) => x.trim()).filter(Boolean)) {
    const byId = /^\d+$/.test(n) ? c.titleOf.get(Number(n)) : undefined
    const hit = byId ?? [...c.quests.keys()].find((p) => p.toLowerCase() === n.toLowerCase())
    if (hit && c.quests.has(hit)) pages.push(hit)
    else unknown.push(n)
  }
  return { pages, unknown }
}

function runPage(ctx: PageContext, era: ReviewEra, sig: ReturnType<typeof needSignals>): RunPage {
  const trimmed = trimForReader(ctx.wikitext, sig.inNotes)
  return { page: ctx.page, pageid: ctx.pageid, pageRev: ctx.pageRev, rulesHash: ctx.rulesHash, era, signals: sig.signals, why: sig.why, audit: false, reused: false, inNotes: sig.inNotes, trimmedBytes: trimmed.bytes, fullBytes: trimmed.fullBytes }
}

export function sortPages(c: Corpus, candidates: readonly string[], forced: ReadonlySet<string>, reviews: ReadonlyMap<number, QuestReview>): Sorted {
  const s: Sorted = { read: [], reuse: [], stamp: [], recheck: [], current: 0, skipped: [], wikiDeleted: [] }
  const day = today()
  for (const page of candidates) {
    const ctx = pageContext(c, page, { signals: [], audit: false, today: day })
    if (typeof ctx === 'string') {
      s.skipped.push(ctx)
      continue
    }
    const review = reviews.get(ctx.pageid) ?? null
    const sig = needSignals({ catalog: ctx.catalog, rules: ctx.rules, wikitext: ctx.wikitext, names: ctx.names, ingredientsOf: c.ingredientsOf })
    const changed = pageChangedWhy(review, ctx.pageRev)
    if (changed !== undefined) {
      sig.signals.push('pageChanged')
      sig.why.push(`pageChanged: ${changed}`)
    }
    const rp = runPage(ctx, reviewEraOf(ctx.catalog), sig)
    const plan = planPage({ review, rev: ctx.pageRev, hash: ctx.rulesHash, signals: sig.signals, forced: forced.has(page) })
    if (plan === 'current') s.current++
    else if (plan === 'recheck') s.recheck.push(page)
    else if (plan === 'reuse') s.reuse.push({ ...rp, reused: true })
    // a {{Delete}} page with a reason is hidden by default on screen: no reader for it unless named; a bare tag is read like any other (2026-12-02)
    else if (plan === 'read' && questHiddenByDefault(ctx.rules) && !forced.has(page)) s.wikiDeleted.push(page)
    else if (plan === 'read') s.read.push(rp)
    else s.stamp.push(rp)
  }
  return s
}

function countSignals(pages: readonly RunPage[]): Record<string, number> {
  const out: Record<string, number> = {}
  for (const p of pages) for (const s of p.signals) out[s] = (out[s] ?? 0) + 1
  return Object.fromEntries(Object.entries(out).sort((a, b) => b[1] - a[1]))
}

function readerTodo(c: Corpus, p: RunPage, outPath: string, prior?: QuestReview): Record<string, unknown> {
  const ctx = pageContext(c, p.page, { signals: p.signals, audit: p.audit, today: today() }) as PageContext
  return {
    task: 'read',
    brief: READER_BRIEF,
    page: p.page,
    pageid: p.pageid,
    pageRev: p.pageRev,
    era: p.era,
    signals: p.signals,
    why: p.why,
    outPath,
    catalog: catalogView(ctx.catalog),
    rules: rulesView(ctx.rules),
    links: dedupe(linkTargets(ctx.wikitext)),
    near: nearView(c, ctx, prior),
    wikitextBytes: { trimmed: p.trimmedBytes, full: p.fullBytes },
    wikitext: trimForReader(ctx.wikitext, p.inNotes).text
  }
}

function writeReaderFiles(c: Corpus, read: readonly RunPage[], reuse: readonly RunPage[], reviews: ReadonlyMap<number, QuestReview>): Batch[] {
  const w = workPaths(c.work)
  const items: BatchItem[] = read.map((p) => {
    const file = pageFile(w.todo, p.pageid)
    const fileBytes = writeWorkFile(file, readerTodo(c, p, pageFile(w.out, p.pageid), reviews.get(p.pageid)))
    return { file, page: p.page, bytes: p.trimmedBytes, fullBytes: p.fullBytes, fileBytes }
  })
  for (const p of reuse) {
    const reading = reviews.get(p.pageid)?.reading
    if (reading) writeJson(pageFile(w.out, p.pageid), reading)
  }
  const batches = makeBatches(items, READER_CAPS)
  writeJson(join(w.todo, 'BATCHES.json'), { brief: READER_BRIEF, model: 'haiku', batches })
  return batches
}

function budgetOf(batches: readonly Batch[]): RunState['budget'] {
  const sum = (f: (b: Batch) => number): number => batches.reduce((n, b) => n + f(b), 0)
  const full = sum((b) => b.fullWikitextBytes)
  const files = sum((b) => b.fileBytes)
  return { readers: sum((b) => b.files.length), batches: batches.length, fileBytes: files, tokens: tokensOf(files), wikitextBytes: sum((b) => b.wikitextBytes), fullWikitextBytes: full, fullTokens: tokensOf(files - sum((b) => b.wikitextBytes) + full) }
}

const kb = (n: number): string => `${(n / 1024).toFixed(1)} KB`

/** The owner or log overrides `--recheck` reads again: among the candidates, those whose page moved, and any named with `--pages`. */
export function recheckPages(c: Corpus, candidates: readonly string[], reviews: ReadonlyMap<number, QuestReview>, named: ReadonlySet<string> = new Set()): string[] {
  return candidates.filter((page) => {
    const id = c.idOf.get(page)
    const r = id === undefined ? undefined : reviews.get(id)
    return r !== undefined && isHandOrLog(r) && (named.has(page) || r.pageRev !== revOf(c, r.pageid))
  })
}

function printPrepare(run: RunState, s: Sorted, batches: readonly Batch[]): void {
  console.log(`eras: ${run.eras.join(', ')}; seed ${run.seed}`)
  console.log(`up to date ${String(s.current)}; to read ${String(run.pages.filter((p) => !p.reused).length)} (audit ${String(run.pages.filter((p) => p.audit).length)}); stored reading compared again ${String(s.reuse.length)}; rules stamps ${String(run.stamps.length)}; owner/log overrides to re-check ${String(s.recheck.length)}`)
  console.log(`need signals: ${Object.entries(run.signalCounts).map(([k, v]) => `${k} ${String(v)}`).join(', ') || 'none'}`)
  for (const p of run.rechecked ?? []) console.log(`owner/log override read again (--recheck): ${p}; collect replaces it with the new reading and says which`)
  for (const p of s.recheck) console.log(`owner/log override to re-check, not read (prepare --recheck reads it): ${p}  ${editLink(p)}`)
  for (const sk of s.skipped) console.log(`skipped: ${sk}`)
  if (s.wikiDeleted.length) console.log(`left unread, their {{Delete}} tag gives a reason (name one with --pages to read it): ${s.wikiDeleted.join(', ')}`)
  for (const b of batches) console.log(`batch ${String(b.n)}: ${String(b.files.length)} pages, wikitext ${kb(b.wikitextBytes)} (whole pages ${kb(b.fullWikitextBytes)}), work files ${kb(b.fileBytes)}, ~${String(b.tokens)} tokens`)
  const bud = run.budget
  console.log(`run input: ${String(bud.readers)} pages in ${String(bud.batches)} batches, ~${String(bud.tokens)} tokens (whole pages would be ~${String(bud.fullTokens)}); wikitext ${kb(bud.wikitextBytes)} of ${kb(bud.fullWikitextBytes)}`)
}

/** `c` defaults to this checkout's data, with the store and scratch beside it (a test passes its own). */
export function prepare(root: string, opts: PrepareOptions, c: Corpus = loadCorpus(root)): RunState {
  if (existsSync(workPaths(c.work).run)) throw new Error('a run is open (scripts/sources/cache/quest-review/run.json): finish it with collect, or start over with prepare --fresh')
  const reviews = new Map(readQuestReviews(c.work).map((r) => [r.pageid, r]))
  const named = opts.pages ? resolvePages(c, opts.pages) : { pages: [], unknown: [] }
  for (const u of named.unknown) console.log(`not a quest page of the catalog: ${u}`)
  const candidates = opts.pages ? named.pages : [...c.quests.values()].filter((q) => opts.eras.includes(reviewEraOf(q))).map((q) => q.page)
  const s = sortPages(c, candidates, new Set(named.pages), reviews)
  const again = opts.recheck ? recheckPages(c, candidates, reviews, new Set(named.pages)) : []
  if (again.length > 0) {
    // read again as a page with no review (a reader, the page's own revision); the stored one stays until `collect`
    const bare = new Map([...reviews].filter(([id]) => !again.some((a) => c.idOf.get(a) === id)))
    const more = sortPages(c, again, new Set(again), bare)
    s.current -= again.filter((p) => !s.recheck.includes(p)).length
    s.recheck = s.recheck.filter((p) => !again.includes(p))
    s.read.push(...more.read)
    s.skipped.push(...more.skipped)
  }
  const signalCounts = countSignals(s.read)
  const ranked = [...s.read].sort((a, b) => needRank(c.rules[a.page]) - needRank(c.rules[b.page]) || (a.page < b.page ? -1 : 1))
  const read = opts.limit === undefined ? ranked : ranked.slice(0, opts.limit)
  const audit = opts.pages ? [] : seededShuffle(s.stamp.filter((p) => !questHiddenByDefault(c.rules[p.page])), opts.seed).slice(0, auditSize(opts.audit, read.length)).map((p) => ({ ...p, audit: true }))
  const auditIds = new Set(audit.map((p) => p.pageid))
  const toRead = [...read, ...audit]
  const batches = writeReaderFiles(c, toRead, s.reuse, reviews)
  const run: RunState = { createdAt: new Date().toISOString(), eras: opts.eras, seed: opts.seed, auditAsked: opts.audit, pages: [...toRead, ...s.reuse], stamps: s.stamp.filter((p) => !auditIds.has(p.pageid)), recheck: s.recheck, rechecked: again, signalCounts, budget: budgetOf(batches), decided: [], judge: [], flagged: [], auditDiffs: [], compared: false }
  writeRun(c.work, run)
  printPrepare(run, s, batches)
  return run
}

// ---- compare ----------------------------------------------------------------------------------

function judgeFile(c: Corpus, ctx: PageContext, p: RunPage, d: Extract<ReturnType<typeof decideReading>, { kind: 'judge' }>): Record<string, unknown> {
  const w = workPaths(c.work)
  const file: Record<string, unknown> = {
    task: 'judge',
    brief: JUDGE_BRIEF,
    page: p.page,
    pageid: p.pageid,
    pageRev: p.pageRev,
    finalPath: pageFile(w.final, p.pageid),
    era: p.era,
    signals: p.signals,
    catalog: catalogView(ctx.catalog),
    rules: rulesView(ctx.rules),
    reading: d.reading,
    differences: diffLines(d.differences),
    validation: d.validation,
    wikitext: trimForReader(ctx.wikitext, true).text
  }
  if (ctx.witness) file.witness = ctx.witness
  // the lines the wiki changed since our first copy, newest first: on a self-contradicting page the newer edit wins
  // (owner 2026-12-14; JUDGE.md "Newer lines")
  const newer = pageLineEdits(c.root, p.pageid)
  if (newer !== undefined && newer.length > 0) file.newerLines = newer.map((e) => `${e.since} line ${String(e.line)}: ${e.text}`)
  return file
}

/**
 * The page's decision, or why there is none. A stored reading compared again (`reused`) whose
 * review is a Sonnet ruling, or an AI override with no stored reading, is decided from the ruling
 * itself first (`carriedRuling`, questReviewDecide.ts); only a contradiction falls back to the
 * reading, and an override with no reading then needs a reader.
 */
function readPage(c: Corpus, p: RunPage): { ctx: PageContext; d: ReturnType<typeof decideReading> } | string {
  const ctx = pageContext(c, p.page, { signals: p.signals, audit: p.audit, today: today() })
  if (typeof ctx === 'string') return ctx
  if (ctx.pageRev !== p.pageRev || ctx.rulesHash !== p.rulesHash) return 'the page or the rules moved since prepare: prepare again'
  const prior = p.reused ? readReview(c.work, p.pageid) : null
  const carried = carriedRuling(prior, ctx)
  if (carried) return { ctx, d: carried }
  if (p.reused && !prior?.reading) return `an AI override with no stored reading, its rules moved and it contradicts them: read it again (prepare --pages="${p.page}")`
  const raw = readJsonFile(pageFile(workPaths(c.work).out, p.pageid))
  if (!raw.ok) return `reader output: ${raw.why}`
  const d = decideReading(raw.value, ctx)
  return d.kind === 'flag' ? d.why : { ctx, d }
}

function comparePage(c: Corpus, run: RunState, p: RunPage, items: BatchItem[]): void {
  const read = readPage(c, p)
  if (typeof read === 'string') {
    run.flagged.push({ page: p.page, pageid: p.pageid, why: read })
    return
  }
  const { ctx, d } = read
  if (d.kind === 'flag') return
  if (p.audit && d.differences.length > 0) run.auditDiffs.push({ page: p.page, differences: diffLines(d.differences) })
  if (d.kind === 'done') {
    run.decided.push(d.review)
    return
  }
  const file = pageFile(workPaths(c.work).judge, p.pageid)
  const fileBytes = writeWorkFile(file, judgeFile(c, ctx, p, d))
  run.judge.push({ pageid: p.pageid, differences: d.differences, readingOk: d.validation.ok })
  items.push({ file, page: p.page, bytes: p.trimmedBytes, fullBytes: p.fullBytes, fileBytes })
}

export function compare(root: string, corpus?: Corpus): RunState {
  const run = readRun(corpus?.work ?? root)
  if (!run) throw new Error('no open run: run prepare first')
  if (run.compared) throw new Error('this run was compared already: run collect')
  const c = corpus ?? loadCorpus(root)
  const items: BatchItem[] = []
  for (const p of run.pages) comparePage(c, run, p, items)
  const batches = makeBatches(items, JUDGE_CAPS)
  writeJson(join(workPaths(c.work).judge, 'BATCHES.json'), { brief: JUDGE_BRIEF, model: 'sonnet', batches })
  run.compared = true
  writeRun(c.work, run)
  const by = (v: string): number => run.decided.filter((r) => r.verdict === v).length
  console.log(`agrees ${String(by('agrees'))}; additive overrides (no judge) ${String(by('override'))}; flagged ${String(by('flagged') + run.flagged.length)}; contradictions for the judge ${String(run.judge.length)} in ${String(batches.length)} batches (~${String(batches.reduce((n, b) => n + b.tokens, 0))} tokens)`)
  for (const f of run.flagged) console.log(`flagged: ${f.page}: ${f.why}`)
  return run
}
