/**
 * `collect`, `status` and `owner`: the stages that write the committed review store
 * (`scripts/sources/quest-review/<pageid>.json`) and say what it holds (plan Q4 revised, F4.2,
 * D12, D15, D17, D18). No model call. `collect` folds the judges' finals and the run's stamps
 * into the store, never over an owner or log override, retires what now agrees, appends the
 * ledger line, prints the report (every live override with its wiki edit link) and clears the
 * scratch folders.
 */
import { rulesHash, sortedJson } from './questReviewCompare'
import { decideJudge, decideOwner, keepOwner, redecided } from './questReviewDecide'
import type { Decision, OwnerResult, PageContext } from './questReviewDecide'
import type { ReaderOutput } from './questReviewSchema'
import { erasAt, reviewEraOf } from './questReviewSelect'
import type { ReviewEra } from './questReviewSelect'
import { isHandOrLog, readQuestReviews, readReview, writeReview } from './questReviewStore'
import type { QuestReview } from './questReviewStore'
import { sortPages } from './questReviewRun'
import type { NeedSignal } from './questReviewSignals'
import { appendLedger, clearScratch, editLink, loadCorpus, pageContext, pageFile, readJsonFile, readRun, revOf, today, workPaths } from './questReviewWork'
import type { Corpus, RunPage, RunState } from './questReviewWork'

type Tally = Record<'pages' | 'agreed' | 'overrides' | 'retired' | 'flagged' | 'stamps', number>
const zero = (): Tally => ({ pages: 0, agreed: 0, overrides: 0, retired: 0, flagged: 0, stamps: 0 })

/** Is this override applied by the pack today (D12)? */
export function isLive(c: Corpus, r: QuestReview): boolean {
  if (r.verdict !== 'override') return false
  if (r.pageRev !== revOf(c, r.pageid)) return false
  return isHandOrLog(r) || r.rulesHash === rulesHash(c.rules[r.page] ?? {})
}

function judged(c: Corpus, p: RunPage): Decision {
  const ctx = pageContext(c, p.page, { signals: p.signals, audit: p.audit, today: today() })
  if (typeof ctx === 'string') return { kind: 'flag', why: ctx }
  const w = workPaths(c.work)
  const file = readJsonFile(pageFile(w.judge, p.pageid))
  const reading = file.ok ? (file.value as { reading?: ReaderOutput }).reading : undefined
  const raw = readJsonFile(pageFile(w.final, p.pageid))
  if (!reading) return { kind: 'flag', why: 'judge work file lost' }
  if (!raw.ok) return { kind: 'flag', why: `judge output: ${raw.why}` }
  return decideJudge(raw.value, ctx, reading)
}

const stampOf = (p: RunPage, day: string): QuestReview => ({ page: p.page, pageid: p.pageid, pageRev: p.pageRev, rulesHash: p.rulesHash, reviewedAt: day, verdict: 'rules' })

interface Folded {
  written: QuestReview[]
  retired: string[]
  kept: string[]
  /** owner or log overrides `prepare --recheck` read again, by page: what replaced them */
  replaced: string[]
  byEra: Partial<Record<ReviewEra, Tally>>
}

function count(t: Tally, r: QuestReview, retired: boolean): void {
  if (r.verdict === 'rules') t.stamps++
  else t.pages++
  if (r.verdict === 'agrees') t.agreed++
  if (r.verdict === 'override') t.overrides++
  if (r.verdict === 'flagged') t.flagged++
  if (retired) t.retired++
}

/** What a new reading does to the owner or log override already stored for its page: there is
 *  none (`free`), it stands (`kept`), or the page was read again under the override policy and the
 *  reading replaces it (`again`). */
function overrideFate(prior: QuestReview | null, r: QuestReview, run: RunState): 'free' | 'kept' | 'again' {
  if (!prior || !isHandOrLog(prior)) return 'free'
  // a flagged reading (a name not on the page, a lost output) never replaces an owner or log override: it stands and the page is read again
  return r.verdict !== 'flagged' && (run.rechecked ?? []).includes(r.page) ? 'again' : 'kept'
}

/** The report line for an owner or log override a reading replaced (never silent). */
function replacedLine(r: QuestReview, prior: QuestReview): string {
  const what = r.verdict === 'override' ? `replaced by an AI override (${r.reason ?? 'no reason'}; ${r.note ?? 'no note'})` : 'retired: the parser reads the guide without a gross error'
  return `${r.page}: the ${prior.by ?? 'owner'} override (read at ${String(prior.pageRev)}) is ${what}`
}

function fold(root: string, run: RunState, reviews: readonly QuestReview[]): Folded {
  const eraOf = new Map([...run.pages, ...run.stamps].map((p) => [p.pageid, p.era]))
  const f: Folded = { written: [], retired: [], kept: [], replaced: [], byEra: {} }
  for (const r of reviews) {
    const prior = readReview(root, r.pageid)
    const fate = overrideFate(prior, r, run)
    if (fate === 'kept') {
      f.kept.push(r.page)
      continue
    }
    // read again under the override policy: the reading replaces the owner/log override, and the report says so
    if (fate === 'again' && prior) f.replaced.push(replacedLine(r, prior))
    const retired = prior?.verdict === 'override' && (r.verdict === 'agrees' || r.verdict === 'rules')
    if (retired) f.retired.push(r.page)
    count((f.byEra[eraOf.get(r.pageid) ?? 'classic'] ??= zero()), r, retired)
    writeReview(root, r)
    f.written.push(r)
  }
  return f
}

function overrideBlock(r: QuestReview): string[] {
  const unresolved = r.validation?.unresolved ?? []
  return [
    `== ${r.page} (${r.by ?? 'ai'}, ${r.reason ?? 'no reason'}, revision ${String(r.pageRev)})`,
    `   note: ${r.note ?? ''}`,
    ...(unresolved.length > 0 ? [`   unresolved (kept as the page writes them; a Wiki Gaps row or a parser gap): ${unresolved.join('; ')}`] : []),
    `   edit: ${editLink(r.page)}`,
    `   wikiFix: ${r.wikiFix ?? '(none given)'}`,
    ...(r.override?.spellings ?? []).map((x) => `   wikiFix (spelling): write [[${x.means}]] where the page writes "${x.page}" (the ${x.kind}'s page in our data)`)
  ]
}

function grouped(rows: readonly (readonly [string, string])[]): string[] {
  const m = new Map<string, Set<string>>()
  for (const [key, page] of rows) m.set(key, (m.get(key) ?? new Set()).add(page))
  return [...m].sort((a, b) => b[1].size - a[1].size).map(([k, set]) => {
    const pages = [...set]
    return `   ${String(pages.length)}  ${k}: ${pages.slice(0, 4).join(' | ')}${pages.length > 4 ? ' ...' : ''}`
  })
}

/** Live overrides by signal and reason; and what the bar left out (an `agrees` or FACT-only review's MINOR differences), by its rule. */
function patterns(live: readonly QuestReview[], all: readonly QuestReview[]): string[] {
  const group = (key: (r: QuestReview) => string): string[] => grouped(live.map((r) => [key(r), r.page] as const))
  const minor = grouped(all.flatMap((r) => (r.minor ?? []).map((line) => [line.split(':')[0], r.page] as const)))
  return ['Patterns worth a parser rule', ' by need signal:', ...group((r) => (r.audit ? 'audit (no signal)' : (r.signals ?? []).join(' + ') || 'none recorded')), ' by reason:', ...group((r) => r.reason ?? 'none'), ' MINOR differences the bar left to the rules (pages):', ...minor]
}

function auditLines(run: RunState): string[] {
  const audit = run.pages.filter((p) => p.audit)
  if (audit.length === 0) return []
  const wrong = run.auditDiffs.length
  const out = [`audit: ${String(audit.length)} signal-free pages read; the rules were wrong on ${String(wrong)} (${((100 * wrong) / audit.length).toFixed(0)}%)`]
  for (const a of run.auditDiffs) out.push(`   signal to add? ${a.page}: ${a.differences.slice(0, 3).join('; ')}`)
  return out
}

function recheckList(c: Corpus, all: readonly QuestReview[]): QuestReview[] {
  return all.filter((r) => isHandOrLog(r) && r.pageRev !== revOf(c, r.pageid))
}

export function collect(root: string, corpus?: Corpus): void {
  const run = readRun(corpus?.work ?? root)
  if (!run?.compared) throw new Error('no compared run: run prepare, the readers and compare first')
  const c = corpus ?? loadCorpus(root)
  const work = c.work
  const decided = [...run.decided]
  for (const j of run.judge) {
    const p = run.pages.find((x) => x.pageid === j.pageid)
    if (!p) continue
    const d = judged(c, p)
    if (d.kind === 'done') decided.push(d.review)
    else run.flagged.push({ page: p.page, pageid: p.pageid, why: d.kind === 'flag' ? d.why : 'judge output missing' })
  }
  const day = today()
  const f = fold(work, run, [...decided, ...run.stamps.map((p) => stampOf(p, day))])
  const all = readQuestReviews(work)
  const live = all.filter((r) => isLive(c, r))
  const sum = Object.values(f.byEra).reduce<Tally>((a, t) => Object.fromEntries(Object.entries(a).map(([k, v]) => [k, v + t[k as keyof Tally]])) as Tally, zero())
  const models = [...new Set(decided.flatMap((r) => r.models ?? []))].sort()
  appendLedger(work, { date: day, kind: 'quest-review', started: run.createdAt, ended: new Date().toISOString(), models, pages: sum.pages, agreed: sum.agreed, overrides: sum.overrides, direct: decided.filter((r) => r.verdict === 'override' && r.models?.length === 1).length, judged: run.judge.length, retired: sum.retired, flagged: sum.flagged + run.flagged.length, stamps: sum.stamps, byEra: f.byEra, signals: run.signalCounts, audit: { pages: run.pages.filter((p) => p.audit).length, wrong: run.auditDiffs.length, seed: run.seed }, budget: run.budget })
  const lines = [
    `reviewed ${String(sum.pages)}: agreed ${String(sum.agreed)}, overrides ${String(sum.overrides)} (additive, no judge ${String(decided.filter((r) => r.verdict === 'override' && r.models?.length === 1).length)}; judged ${String(run.judge.length)}), retired ${String(sum.retired)}, flagged ${String(sum.flagged + run.flagged.length)}; rules stamps ${String(sum.stamps)}`,
    `need signals: ${Object.entries(run.signalCounts).map(([k, v]) => `${k} ${String(v)}`).join(', ') || 'none'}`,
    ...auditLines(run),
    ...f.kept.map((p) => `kept the owner/log override of ${p}`),
    ...f.replaced.map((x) => `owner/log override read again, ${x}`),
    ...f.retired.map((p) => `retired: ${p} (the rules now agree; the override became a stamp)`),
    ...run.flagged.map((x) => `flagged: ${x.page}: ${x.why}`),
    '',
    `live overrides: ${String(live.length)}`,
    ...live.flatMap(overrideBlock),
    '',
    ...recheckList(c, all).flatMap((r) => ['owner overrides to re-check (the page moved):', ...overrideBlock(r)]),
    ...patterns(live, all)
  ]
  console.log(lines.join('\n'))
  clearScratch(work)
}

// ---- status -----------------------------------------------------------------------------------

/** Pages one signal alone sends to a reader: no other signal names them. */
function addedBy(read: readonly RunPage[], sig: NeedSignal): number {
  return read.filter((p) => p.signals.length === 1 && p.signals[0] === sig).length
}

/** The signals added 2026-12-02 (D20, D26) and 2026-12-05 (new or changed): what each adds to the due list on its own. */
const NEW_SIGNALS: readonly NeedSignal[] = ['getNeverHandedIn', 'factionHitNoStep', 'pageChanged']

function eraLine(c: Corpus, label: string, eras: readonly ReviewEra[], reviews: ReadonlyMap<number, QuestReview>): string {
  const pages = [...c.quests.values()].filter((q) => eras.includes(reviewEraOf(q))).map((q) => q.page)
  const s = sortPages(c, pages, new Set(), reviews)
  const counts: Record<string, number> = {}
  for (const p of s.read) for (const sig of p.signals) counts[sig] = (counts[sig] ?? 0) + 1
  const bytes = s.read.reduce((n, p) => n + p.trimmedBytes, 0)
  const full = s.read.reduce((n, p) => n + p.fullBytes, 0)
  const adds = NEW_SIGNALS.map((x) => `${x} ${String(addedBy(s.read, x))}`)
  return [
    `${label} (${eras.join(', ')}): ${String(pages.length)} quest pages; up to date ${String(s.current)}; to read ${String(s.read.length)}; stored reading to compare again ${String(s.reuse.length)}; rules stamps due ${String(s.stamp.length)}; owner/log to re-check ${String(s.recheck.length)}; wiki {{Delete}} with a reason left unread ${String(s.wikiDeleted.length)}`,
    `   pages a signal alone adds: ${adds.join(', ')}`,
    `   signals: ${Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${String(v)}`).join(', ') || 'none'}`,
    `   reader wikitext: ${String(Math.round(bytes / 1024))} KB trimmed of ${String(Math.round(full / 1024))} KB (~${String(Math.ceil(bytes / 4))} of ~${String(Math.ceil(full / 4))} tokens, before the work files' own fields); at least ${String(Math.ceil(s.read.length / 10))} batches (prepare gives the real split)`
  ].join('\n')
}

export function status(root: string, now: Date): void {
  const c = loadCorpus(root)
  const all = readQuestReviews(root)
  const reviews = new Map(all.map((r) => [r.pageid, r]))
  const by = (v: string): number => all.filter((r) => r.verdict === v).length
  const live = all.filter((r) => isLive(c, r))
  const staleAi = all.filter((r) => r.verdict === 'override' && !isHandOrLog(r) && !isLive(c, r))
  console.log(`store: ${String(all.length)} review files; agrees ${String(by('agrees'))}, rules stamps ${String(by('rules'))}, overrides ${String(by('override'))}, flagged ${String(by('flagged'))}`)
  console.log(`live overrides ${String(live.length)} (ai ${String(live.filter((r) => !isHandOrLog(r)).length)}, owner ${String(live.filter((r) => r.by === 'owner').length)}, log ${String(live.filter((r) => r.by === 'log').length)}); stale AI overrides waiting on a review ${String(staleAi.length)}`)
  console.log(`the bar: live AI overrides with steps ${String(live.filter((r) => !isHandOrLog(r) && r.override?.steps).length)}, FACT patches only ${String(live.filter((r) => !isHandOrLog(r) && r.override && !r.override.steps).length)}; agrees with MINOR differences ${String(all.filter((r) => r.verdict === 'agrees' && r.minor?.length).length)}`)
  // every override whose page revision moved (a delta's changed quest pages): AI ones go to a reader as pageChanged; owner and log ones wait for `prepare --recheck`
  for (const r of all.filter((x) => x.verdict === 'override' && !isHandOrLog(x) && x.pageRev !== revOf(c, x.pageid))) console.log(`AI override whose page moved (prepare reads it): ${r.page} (read at ${String(r.pageRev)}, page now ${String(revOf(c, r.pageid) ?? '?')})`)
  for (const r of recheckList(c, all)) console.log(`owner override to re-check (prepare --recheck reads it): ${r.page} (read at ${String(r.pageRev)}, page now ${String(revOf(c, r.pageid) ?? '?')})`)
  console.log(eraLine(c, 'current eras', erasAt(now), reviews))
  if (!erasAt(now).includes('kunark')) console.log(eraLine(c, 'Kunark pre-analysis', ['kunark'], reviews))
  if (readRun(root)) console.log('a run is open: scripts/sources/cache/quest-review/run.json')
}

// ---- rehash -----------------------------------------------------------------------------------

/**
 * After a change to `rulesHash`'s definition (never after a change to what the rules read): every
 * review at the page's current revision is re-stamped with the new hash, no model. A flagged review
 * with no stored reading is left as it is, so the next `prepare` reads it again. Returns the pages
 * left for a reader.
 */
export function rehash(root: string, corpus?: Corpus): string[] {
  const c = corpus ?? loadCorpus(root)
  const toRead: string[] = []
  let restamped = 0
  let same = 0
  let moved = 0
  for (const r of readQuestReviews(c.work)) {
    const hash = rulesHash(c.rules[r.page] ?? {})
    if (r.pageRev !== revOf(c, r.pageid)) moved++
    else if (r.verdict === 'flagged' && !r.reading) toRead.push(r.page)
    else if (hash === r.rulesHash) same++
    else {
      writeReview(c.work, { ...r, rulesHash: hash })
      restamped++
    }
  }
  console.log(`rehash: re-stamped ${String(restamped)}, already current ${String(same)}, page moved (left for prepare) ${String(moved)}, flagged with no stored reading (left for a reader) ${String(toRead.length)}`)
  if (toRead.length > 0) console.log(`read them again: bash scripts/community/quest-review.sh prepare --pages="${toRead.join(',')}"`)
  return toRead
}

// ---- redecide ---------------------------------------------------------------------------------

export interface Redecided {
  /** pages whose stored review changed, with the verdict before and after */
  changed: { page: string; from: string; to: string }[]
  same: number
  /** the page's revision moved: `prepare` reads those */
  moved: number
  /** its rules moved into a contradiction no judge ruled on: a judge file from `prepare --audit=0` */
  judge: string[]
}

/** What a review says, without the day it was written: a re-decision that changes nothing leaves the file alone. */
const substance = (r: QuestReview): string => sortedJson({ ...r, reviewedAt: '' })
const verdictOf = (r: QuestReview): string => (r.verdict === 'override' && r.override && !r.override.steps ? 'override (FACT patches)' : r.verdict)

/** An AI override whose rules moved: no longer applied until it is decided again (or a judge rules). */
const staleAi = (c: Corpus, r: QuestReview): boolean => r.verdict === 'override' && !isHandOrLog(r) && r.rulesHash !== rulesHash(c.rules[r.page] ?? {})

/** One stored review decided again, or why it is left: its page moved (prepare's), same, or a contradiction for a judge. */
function redecideOne(c: Corpus, r: QuestReview): QuestReview | 'moved' | 'same' | 'judge' {
  if (r.pageRev !== revOf(c, r.pageid)) return 'moved'
  const ctx = pageContext(c, r.page, { signals: r.signals ?? [], audit: r.audit === true, today: today() })
  const d = typeof ctx === 'string' ? undefined : redecided(r, ctx)
  if (d?.kind === 'judge' || (d === undefined && staleAi(c, r))) return 'judge'
  return d?.kind !== 'done' || substance(d.review) === substance(r) ? 'same' : d.review
}

function printRedecided(res: Redecided): void {
  const tally = new Map<string, number>()
  for (const x of res.changed) tally.set(`${x.from} -> ${x.to}`, (tally.get(`${x.from} -> ${x.to}`) ?? 0) + 1)
  console.log(`redecide: changed ${String(res.changed.length)} (${[...tally].map(([k, v]) => `${k} ${String(v)}`).join(', ') || 'none'}), unchanged ${String(res.same)}, page moved (left for prepare) ${String(res.moved)}, for a judge ${String(res.judge.length)}`)
  for (const x of res.changed) console.log(`   ${x.page}: ${x.from} -> ${x.to}`)
  if (res.judge.length > 0) console.log(`contradicts its moved rules on something no judge ruled on: prepare --audit=0 on its era (no --pages) re-compares it and writes its judge file; ${res.judge.join(', ')}`)
}

/**
 * After a change to the bar or the decide rules (questReviewCompare.ts weights, questReviewDecide.ts), or to what
 * the rules read: every AI review at the page's current revision is decided again from what the store holds
 * (`redecided`: a ruling as it stands, carried across moved rules while its contradictions are the ones it was ruled
 * on; a Haiku reading from the stored reading), no model, any era. Only a review whose decision changed is written;
 * one that needs a judge is listed. A page whose revision moved is `prepare`'s (a reader).
 */
export function redecide(root: string, corpus?: Corpus): Redecided {
  const c = corpus ?? loadCorpus(root)
  const res: Redecided = { changed: [], same: 0, moved: 0, judge: [] }
  for (const r of readQuestReviews(c.work)) {
    const next = redecideOne(c, r)
    if (next === 'moved') res.moved++
    else if (next === 'same') res.same++
    else if (next === 'judge') res.judge.push(r.page)
    else {
      writeReview(c.work, next)
      res.changed.push({ page: r.page, from: verdictOf(r), to: verdictOf(next) })
    }
  }
  printRedecided(res)
  return res
}

// ---- owner ------------------------------------------------------------------------------------

function ownerResult(ctx: PageContext, prior: QuestReview | null, file: string | undefined): OwnerResult {
  if (file === undefined) {
    if (!prior || !isHandOrLog(prior)) throw new Error(`${ctx.page} has no owner or log override to keep`)
    return keepOwner(prior, ctx)
  }
  const raw = readJsonFile(file)
  if (!raw.ok) throw new Error(`${file}: ${raw.why}`)
  const res = decideOwner(raw.value, ctx)
  const outranked = res.ok && prior?.by === 'log' && res.review.by === 'owner' && prior.pageRev === ctx.pageRev
  if (outranked) throw new Error(`${ctx.page} has a log override at this revision; the log outranks a hand-written one`)
  return res
}

/** `owner --file=` stores a hand-written override; `owner --keep` (no file) re-stamps the stored one. */
export function owner(root: string, page: string, file: string | undefined, keep: boolean): void {
  if (!keep && file === undefined) throw new Error('owner needs --file=<json> or --keep')
  const c = loadCorpus(root)
  const ctx = pageContext(c, page, { signals: [], audit: false, today: today() })
  if (typeof ctx === 'string') throw new Error(ctx)
  const res = ownerResult(ctx, readReview(root, ctx.pageid), keep ? undefined : file)
  if (!res.ok) throw new Error(`override refused:\n  ${res.faults.join('\n  ')}`)
  writeReview(root, res.review)
  console.log(`stored ${res.review.by ?? 'owner'} override for ${page} at revision ${String(ctx.pageRev)}\n${overrideBlock(res.review).join('\n')}`)
}
