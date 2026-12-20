/**
 * What one subagent output makes of a page (plan Q4 revised, D10 to D18). PURE: the run
 * (questReviewRun.ts) reads the files and writes what this returns.
 *
 *   reader output  agrees with the rules, or differs only in MINOR ways -> stamp `agrees` (the MINOR ones listed)
 *                  only additive counted differences, valid -> override straight away (models: haiku)
 *                  only additive, a name fails      -> flagged (the page is read again next time)
 *                  a SERIOUS or FACT contradiction  -> a judge file for a Sonnet subagent
 *   judge output   rules | flagged | override (validated again; `restsOnWitness` -> by: 'log')
 *   owner input    validated the same way, stored with by: 'owner' (or 'log' with evidence)
 *
 * The bar (audit 2026-12-05 D, questReviewCompare.ts): an AI override keeps its steps only on a SERIOUS
 * difference; with FACT ones only it is field patches over the rule steps (`barOverride`); it retires once no
 * SERIOUS or FACT difference is left. Owner and log overrides are not held to it.
 *
 * A malformed output flags the page and the rules stand; it never throws.
 */
import type { QuestEntry } from '../../src/shared/types'
import type { QuestDetail } from '../../src/shared/quests/types'
import { questGuideCutFaults } from '../../src/shared/quests/questGuide'
import type { QuestNames } from './questNames'
import type { NameIndexes } from './questPack'
import { barLine, compareReading, contradictionKeys, countedDiffs, describeDiff, hasSerious } from './questReviewCompare'
import type { Comparison, Difference } from './questReviewCompare'
import { checkJudgeOutput, checkOwnerInput, checkReaderOutput, readingFields } from './questReviewSchema'
import type { JudgeOutput, ReaderOutput, ReadingFields, ReviewReason, Witness } from './questReviewSchema'
import { barOverride, isHandOrLog, overrideFrom } from './questReviewStore'
import type { QuestOverride, QuestReview, ReviewBy } from './questReviewStore'
import { evidenceFaults, recordsOf, resolverFor, validateReading } from './questReviewValidate'
import type { CheckedReading, Validation } from './questReviewValidate'

export interface PageContext {
  page: string
  pageid: number
  pageRev: number
  rulesHash: string
  rules: QuestDetail
  catalog: QuestEntry
  wikitext: string
  names: QuestNames
  /** questResolve.ts's tables of our data (questPack.ts `nameIndexes`): the in-our-data checks find a
   *  name the way the pack does. Absent (a test): exact names and redirects only */
  indexes?: NameIndexes
  witness?: Witness
  signals: readonly string[]
  audit: boolean
  today: string
}

export type Decision =
  | { kind: 'done'; review: QuestReview; differences: Difference[] }
  | { kind: 'judge'; reading: ReaderOutput; differences: Difference[]; validation: Validation }
  | { kind: 'flag'; why: string }

const flag = (why: string): Decision => ({ kind: 'flag', why })

function base(ctx: PageContext, models: string[]): QuestReview {
  const r: QuestReview = { page: ctx.page, pageid: ctx.pageid, pageRev: ctx.pageRev, rulesHash: ctx.rulesHash, reviewedAt: ctx.today, by: 'ai', models, verdict: 'agrees' }
  if (ctx.signals.length > 0) r.signals = [...ctx.signals]
  if (ctx.audit) r.audit = true
  return r
}

export function validateFor(f: ReadingFields, ctx: PageContext): CheckedReading {
  return validateReading(f, { wikitext: ctx.wikitext, witness: ctx.witness, resolves: resolverFor(ctx.names, ctx.catalog, ctx.rules, ctx.indexes), records: recordsOf(ctx.names, ctx.indexes) })
}

/** The reader's `problems` as one reason (D18: an additive reading names its own). */
export function reasonFrom(problems: readonly string[]): ReviewReason {
  const text = problems.join(' ').toLowerCase()
  if (/contradict|conflict|disagree/.test(text)) return 'contradiction'
  if (/ambigu|unclear|could mean|not clear/.test(text)) return 'ambiguous'
  if (/missing|not stated|does not say|doesn't say|unknown|not given/.test(text)) return 'missing'
  return 'prose'
}

function noteFrom(problems: readonly string[], diffs: readonly Difference[]): string {
  if (problems.length > 0) return problems.join(' ')
  return `The rules miss ${String(diffs.length)} thing(s) the page states: ${diffs.slice(0, 3).map((d) => d.what).join('; ')}`
}

function wikiFixFrom(diffs: readonly Difference[]): string {
  const fields = [...new Set(diffs.map((d) => d.field))]
  if (fields.includes('steps')) return 'Add a Checklist section ({{CheckboxList}}): one line per step, each naming its NPC and the items handed over ("Give [[Item]] to [[NPC]]").'
  if (fields.includes('handIns')) return 'Write each turn-in as its own line: "Give [[Item]] to [[NPC]]", with the count when more than one.'
  if (fields.includes('factionGates')) return 'Fill the infobox\'s Required Faction row with the faction and the standing.'
  return 'State the missing facts in the Walkthrough as plain lines with links.'
}

/** A compare against this page's rules, weighed on the bar with the catalog's giver and items and the page's wikitext. */
export const compareFor = (f: ReadingFields, ctx: PageContext): Comparison => compareReading(f, ctx.rules, { ...ctx.catalog, wikitext: ctx.wikitext })

/** The MINOR differences a review lists when they are all it has against the rules, or beside FACT patches; none on a SERIOUS override. */
function withMinor(r: QuestReview, cmp: Comparison): QuestReview {
  const { minor: _m, ...rest } = r
  const minor = hasSerious(cmp) ? [] : cmp.differences.filter((d) => d.severity === 'minor').map(barLine)
  return minor.length > 0 ? { ...rest, minor } : rest
}

/** A ruling with the contradictions it stands on (`ruled`): none, no list. */
function withRuled(r: QuestReview, cmp: Comparison): QuestReview {
  const { ruled: _r, ...rest } = r
  const ruled = contradictionKeys(cmp)
  return ruled.length > 0 ? { ...rest, ruled } : rest
}

/** An unjudged reading's MINOR contradictions are no ruling: they leave the override (the rules stand there). */
const unjudged = (cmp: Comparison): Comparison => ({ ...cmp, differences: cmp.differences.filter((d) => d.additive || d.severity !== 'minor') })

export function decideReading(raw: unknown, ctx: PageContext): Decision {
  const checked = checkReaderOutput(raw)
  if (!checked.ok) return flag(`reader output malformed: ${checked.faults.slice(0, 4).join('; ')}`)
  const reading = checked.value
  if (reading.page !== ctx.page || reading.pageRev !== ctx.pageRev) return flag(`reader output is for "${reading.page}" at ${String(reading.pageRev)}, not this page at ${String(ctx.pageRev)}`)
  const { validation, fields } = validateFor(readingFields(reading), ctx)
  const kept: ReaderOutput = { ...reading, ...fields }
  const cmp = compareFor(fields, ctx)
  const r: QuestReview = { ...base(ctx, ['haiku']), reading: kept }
  if (validation.unresolved.length > 0 || !validation.ok) r.validation = validation
  const counted = countedDiffs(cmp)
  if (counted.length === 0) return { kind: 'done', review: withMinor(r, cmp), differences: cmp.differences }
  if (!counted.every((d) => d.additive)) return { kind: 'judge', reading: kept, differences: cmp.differences, validation }
  if (!validation.ok) {
    return { kind: 'done', review: { ...r, verdict: 'flagged', reason: 'format', note: 'The reading names what is not on the page; the rules stand.' }, differences: cmp.differences }
  }
  const review: QuestReview = { ...r, verdict: 'override', override: barOverride(fields, ctx.rules, unjudged(cmp)), reason: reasonFrom(reading.problems), note: noteFrom(reading.problems, cmp.differences), wikiFix: reading.wikiFix ?? wikiFixFrom(cmp.differences), validation }
  return { kind: 'done', review: withMinor(review, cmp), differences: cmp.differences }
}

function npcsOf(ctx: PageContext): string[] {
  return [ctx.catalog.giver, ...(ctx.catalog.relatedNpcs ?? []), ...(ctx.rules.steps ?? []).map((s) => s.npc)].filter((n): n is string => n !== undefined)
}

/** Validation of an override's names, and of its evidence when it rests on the log. */
function overrideFaults(f: ReadingFields, evidence: readonly string[] | undefined, ctx: PageContext): CheckedReading {
  const checked = validateFor(f, ctx)
  if (evidence === undefined) return checked
  const ev = ctx.witness ? evidenceFaults(evidence, ctx.witness, npcsOf(ctx)) : ['evidence: no witness file for this page']
  const unmatched = [...checked.validation.unmatched, ...ev]
  return { fields: checked.fields, validation: { ...checked.validation, ok: unmatched.length === 0, unmatched } }
}

export function decideJudge(raw: unknown, ctx: PageContext, reading: ReaderOutput): Decision {
  const checked = checkJudgeOutput(raw)
  if (!checked.ok) return flag(`judge output malformed: ${checked.faults.slice(0, 4).join('; ')}`)
  const j = checked.value
  if (j.page !== ctx.page || j.pageRev !== ctx.pageRev) return flag(`judge output is for "${j.page}" at ${String(j.pageRev)}, not this page at ${String(ctx.pageRev)}`)
  const r: QuestReview = { ...base(ctx, ['haiku', 'sonnet']), note: j.note, reading }
  if (j.wikiFix) r.wikiFix = j.wikiFix
  if (j.verdict === 'rules') return { kind: 'done', review: r, differences: [] }
  if (j.verdict === 'flagged') return { kind: 'done', review: { ...r, verdict: 'flagged', reason: j.reason ?? 'ambiguous' }, differences: [] }
  return judgeOverride(j, r, ctx)
}

/** A log-backed ruling is the owner's own play, not an AI reading: never held to the bar. */
function logOverride(r: QuestReview, fields: ReadingFields, ctx: PageContext, evidence: string[]): QuestReview {
  const cmp = compareFor(fields, ctx)
  return { ...r, by: 'log', verdict: 'override', override: overrideFrom(fields, ctx.rules, cmp), evidence }
}

function judgeOverride(j: JudgeOutput, r: QuestReview, ctx: PageContext): Decision {
  const evidence = j.restsOnWitness === true ? (j.evidence ?? []) : undefined
  const { validation, fields } = overrideFaults(j.final ?? {}, evidence, ctx)
  const cmp = compareFor(fields, ctx)
  const done = (review: QuestReview): Decision => ({ kind: 'done', review, differences: cmp.differences })
  if (cmp.differences.length === 0 || (!evidence && countedDiffs(cmp).length === 0)) return done(withMinor(r, cmp))
  if (!validation.ok) return done({ ...r, verdict: 'flagged', reason: j.reason ?? 'format', validation })
  const reviewed: QuestReview = { ...r, reason: j.reason ?? 'prose', validation }
  if (evidence) return done(logOverride(reviewed, fields, ctx, evidence))
  return done(withRuled(withMinor({ ...reviewed, by: 'ai', verdict: 'override', override: barOverride(fields, ctx.rules, cmp) }, cmp), cmp))
}

export type OwnerResult = { ok: true; review: QuestReview } | { ok: false; faults: string[] }

/** A hand-written override (D15): checked, validated, compared; stored with no model named. */
export function decideOwner(raw: unknown, ctx: PageContext): OwnerResult {
  const checked = checkOwnerInput(raw)
  if (!checked.ok) return { ok: false, faults: checked.faults }
  const o = checked.value
  const by: ReviewBy = o.by ?? 'owner'
  const { validation, fields } = overrideFaults(o.override, by === 'log' ? (o.evidence ?? []) : undefined, ctx)
  // a name not on the page or not ours, then an owner-only field the page or the catalog does not hold
  const faults = validation.ok ? ownerOnlyFaults(o.override, ctx) : validation.unmatched
  if (faults.length > 0) return { ok: false, faults }
  const cmp = compareFor(fields, ctx)
  if (cmp.differences.length === 0 && !statesOwnerOnly(o.override)) return { ok: false, faults: ['the rules already read the page this way: nothing to override'] }
  const review: QuestReview = { page: ctx.page, pageid: ctx.pageid, pageRev: ctx.pageRev, rulesHash: ctx.rulesHash, reviewedAt: ctx.today, by, verdict: 'override', override: overrideFrom(fields, ctx.rules, cmp), reason: o.reason, note: o.note, validation }
  if (o.wikiFix) review.wikiFix = o.wikiFix
  if (by === 'log') review.evidence = o.evidence
  return { ok: true, review: withOwnerOnly(review, o.override) }
}

/** A guide cut or an item not needed: something to override even where the rules read every other field alike. */
const statesOwnerOnly = (o: ReadingFields): boolean => (o.guideCuts?.length ?? 0) + (o.notNeeded?.length ?? 0) > 0

/** An owner-only field that does not hold: a guide cut that is not one passage of the page, an item not needed that is
 *  none of the catalog's required items (the page's links: nothing else lists it to take off). */
function ownerOnlyFaults(o: ReadingFields, ctx: PageContext): string[] {
  const listed = new Set((ctx.catalog.requiredItems ?? []).map((i) => i.toLowerCase()))
  const notListed = (o.notNeeded ?? []).filter((i) => !listed.has(i.toLowerCase())).map((i) => `not needed: "${i}" is none of the catalog's required items`)
  return [...questGuideCutFaults(ctx.wikitext, o.guideCuts), ...notListed]
}

/** The fields only a hand-written override states, none a difference the comparison reads: a list of options (a flag on
 *  the page), the passages the Wiki guide leaves out (`guideCuts`) and the catalog items the quest does not need
 *  (`notNeeded`), both held by `ownerOnlyFaults`. */
function withOwnerOnly(review: QuestReview, o: ReadingFields): QuestReview {
  const options = o.options === true ? { options: true as const } : {}
  const cuts = o.guideCuts?.length ? { guideCuts: o.guideCuts } : {}
  const notNeeded = o.notNeeded?.length ? { notNeeded: o.notNeeded } : {}
  return { ...review, override: { ...review.override, ...options, ...cuts, ...notNeeded } }
}

/** `owner --keep`: the stored owner or log override re-stamped at the page's new revision, names checked against it. */
export function keepOwner(review: QuestReview, ctx: PageContext): OwnerResult {
  if (review.verdict !== 'override' || !review.override) return { ok: false, faults: ['the stored review is no override'] }
  const { validation } = overrideFaults(review.override, review.by === 'log' ? (review.evidence ?? []) : undefined, ctx)
  if (!validation.ok) return { ok: false, faults: validation.unmatched }
  // a cut passage the new revision no longer holds (the walkthrough was fixed), or an item not needed the catalog no
  // longer lists: the override is rewritten, never re-stamped
  const ownerFaults = ownerOnlyFaults(review.override, ctx)
  if (ownerFaults.length > 0) return { ok: false, faults: ownerFaults }
  return { ok: true, review: { ...review, pageRev: ctx.pageRev, rulesHash: ctx.rulesHash, reviewedAt: ctx.today, validation } }
}

export const diffLines = (diffs: readonly Difference[]): string[] => diffs.map(describeDiff)
/**
 * A Sonnet ruling (or an AI override stored with no reading) re-decided with no model (D18, 2026-12-02): its
 * rules moved under an unchanged page, or the bar changed (`redecide`). A judged review's stored `reading` is the
 * READER's, so deciding from it again would put the raw Haiku reading back over the judge's final (The Cigar lost
 * the judge's combine step and got back a zone the judge took out). The ruling itself is compared with the rules
 * instead, on the bar: nothing counted left retires it to `agrees` (its MINOR differences listed); otherwise it is
 * kept, re-stamped, as the bar cuts it (its steps on a SERIOUS difference, else FACT patches). Under the same rules
 * a contradiction is the ruling itself; its contradictions are stored as `ruled`. Under MOVED rules the ruling is
 * carried while every contradiction is in `ruled` (the judge ruled on it; owner 2026-12-05: "script first, as little
 * AI as possible"); a new or changed one returns undefined: the caller decides from the reading, a judge rules again. A FACT patch (`stepFacts`) is keyed to the rule steps
 * it was cut against: kept as it is under the same rules, decided from the reading when they moved.
 */
/** An AI override at this revision whose source is not its reading: a Sonnet ruling, or one stored with no reading. */
function isRuling(prior: QuestReview | null, ctx: PageContext): prior is QuestReview & { override: QuestOverride } {
  if (prior?.verdict !== 'override' || !prior.override || isHandOrLog(prior) || prior.pageRev !== ctx.pageRev) return false
  // a Haiku-only override's reading IS its source: deciding from the reading is the same thing
  return !prior.reading || (prior.models ?? []).includes('sonnet')
}

export function carriedRuling(prior: QuestReview | null, ctx: PageContext): Decision | undefined {
  if (!isRuling(prior, ctx)) return undefined
  const sameRules = prior.rulesHash === ctx.rulesHash
  const stamp = { rulesHash: ctx.rulesHash, reviewedAt: ctx.today }
  const kept: Decision = { kind: 'done', review: { ...prior, ...stamp }, differences: [] }
  if (prior.override.stepFacts) return sameRules ? kept : undefined
  const fields = prior.override as ReadingFields
  const cmp = compareFor(fields, ctx)
  const counted = countedDiffs(cmp).length
  // a patch the bar cut already (no steps) under the same rules stands as it is, its MINOR list with it, until nothing counted is left
  if (sameRules && !prior.override.steps && counted > 0) return { ...kept, review: withRuled(kept.review, cmp) }
  if (counted === 0) {
    const { override: _o, reason: _r, wikiFix: _w, ruled: _d, ...rest } = prior
    const agrees = withMinor({ ...rest, ...stamp, verdict: 'agrees' }, cmp)
    return { kind: 'done', review: sameRules && prior.minor ? { ...agrees, minor: prior.minor } : agrees, differences: cmp.differences }
  }
  // moved rules: carried while every contradiction is one the judge ruled on (2026-12-05); a new one needs a judge
  const ruled = new Set(prior.ruled ?? [])
  if (!sameRules && !contradictionKeys(cmp).every((key) => ruled.has(key))) return undefined
  return { kind: 'done', review: withRuled(withMinor({ ...prior, ...stamp, override: barOverride(fields, ctx.rules, cmp) }, cmp), cmp), differences: cmp.differences }
}

/**
 * A stored AI review decided again with no model (`redecide`, questReviewCollect.ts), the page unchanged: a ruling or
 * a reading-less override as `carriedRuling` does, a Haiku-only review from its stored reading. Undefined: nothing to
 * decide again (a `rules` stamp, a judge's `agrees` or `flagged`, an owner or log override, no reading), or a ruling
 * its moved rules contradict anew (the caller lists it for a judge).
 */
export function redecided(prior: QuestReview, ctx: PageContext): Decision | undefined {
  if (isHandOrLog(prior) || prior.verdict === 'rules') return undefined
  const carried = carriedRuling(prior, ctx)
  if (carried) return carried
  if (!prior.reading || (prior.models ?? []).includes('sonnet')) return undefined
  return decideReading(prior.reading, ctx)
}
