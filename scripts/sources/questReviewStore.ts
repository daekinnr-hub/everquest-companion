/**
 * The committed review files, `scripts/sources/quest-review/<pageid>.json` (plan Q4 revised): one
 * per reviewed quest page, a stamp or an override keyed to the page's wiki revision and to the
 * rules' output (D10, D11), and `applyQuestReviews`, the PURE step the pack builder runs: an
 * override is applied only at the revision it was read from (D12), log over owner over AI (D16,
 * D17). Files: sorted keys, two-space indent, trailing newline, so a refresh diffs cleanly.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { joinNotes } from '../../src/shared/quests/questStepRole'
import { questWordedOtherWay } from '../../src/shared/quests/questSameItem'
import type { QuestDetail, QuestDetailIndex, QuestFactionGate, QuestStep, QuestStepFaction } from '../../src/shared/quests/types'
import { compareReading, hasSerious, newHits, rulesHash, sortedJson } from './questReviewCompare'
import type { Comparison, DiffField } from './questReviewCompare'
import { nameCore } from './questReviewText'
import { withTriagedWarn } from './questWarnTriage'
import type { ReaderOutput, ReaderStep, ReadingFields, ReviewReason } from './questReviewSchema'
import { stepId } from './questSteps'
import type { Validation } from './questReviewValidate'

export const REVIEW_DIR = 'scripts/sources/quest-review'

export type ReviewVerdict = 'agrees' | 'override' | 'flagged' | 'rules'
export type ReviewBy = 'ai' | 'owner' | 'log'
/**
 * The FACT a reading states for one rule step, keyed by that step's id (audit 2026-12-05 D): carried onto the rule
 * step, never replacing it. Safe by id: an AI override applies only at the rules it was compared with (`rulesHash`).
 */
export interface StepFacts {
  id: string
  /** a source NPC on a get / loot / buy step that names none */
  npc?: string
  gate?: QuestFactionGate
  say?: string
  optional?: true
  /** the page's faction changes the rule step lacks or states otherwise */
  factions?: QuestStepFaction[]
  /** an item it yields that a later step uses */
  receives?: string[]
  /** the reading's or ruling's warn, note and label for the step (a warn triaged on the step, questWarnTriage.ts;
   *  note and label never compared, like `withReadingRoles`): a judged ruling's own would go with its steps otherwise */
  warn?: string
  note?: string
  role?: QuestStep['role']
}

export type QuestOverride = Partial<Pick<QuestDetail, 'steps' | 'handIns' | 'factionGates' | 'sayLines' | 'prereqQuests' | 'giverLoc' | 'spellings' | 'options' | 'guideCuts' | 'notNeeded'>> & {
  /** FACT patches over the rule steps (an override with no SERIOUS difference never states `steps`) */
  stepFacts?: StepFacts[]
}

export interface QuestReview {
  page: string
  pageid: number
  /** revision the review read (cache/quests/index.json) */
  pageRev: number
  /** `rulesHash` of the rule-read detail at that time */
  rulesHash: string
  reviewedAt: string
  /** absent on a `rules` stamp: no model and no person read the page */
  by?: ReviewBy
  models?: string[]
  /** agrees: read, rules right; override: the stated fields replace the rules'; flagged: only play settles it; rules: no need signal, not read (D18) */
  verdict: ReviewVerdict
  override?: QuestOverride
  reason?: ReviewReason
  note?: string
  wikiFix?: string
  validation?: Validation
  /** the log lines a `by: 'log'` override rests on (D17) */
  evidence?: string[]
  /** the reader's validated output: re-compared with no model when only the rules change (D18) */
  reading?: ReaderOutput
  /** the need signals that sent the page to a reader */
  signals?: string[]
  /** read as a signal-free audit page */
  audit?: true
  /** what the reading states otherwise that the bar does not count (questReviewCompare.ts, MINOR: "<rule>: <what>"),
   *  on an `agrees` or a FACT-only override: "Patterns worth a parser rule" reads them */
  minor?: string[]
  /** a judged ruling's contradictions with the rules it was ruled at (`contradictionKeys`): under moved rules the ruling
   *  is carried while its contradictions are these same ones; a new or changed one goes to a judge */
  ruled?: string[]
}

export const TRUST: Record<ReviewBy, number> = { log: 3, owner: 2, ai: 1 }

/** Owner and log reviews are never dropped silently: a moved revision asks for a re-check (D15). */
export const isHandOrLog = (r: QuestReview): boolean => r.by === 'owner' || r.by === 'log'

export const reviewPath = (root: string, pageid: number): string => join(root, REVIEW_DIR, `${String(pageid)}.json`)
export const reviewJson = (r: QuestReview): string => `${sortedJson(r)}\n`

function looksLikeReview(v: unknown): v is QuestReview {
  if (typeof v !== 'object' || v === null) return false
  const r = v as Record<string, unknown>
  return typeof r.page === 'string' && typeof r.pageid === 'number' && typeof r.pageRev === 'number' && typeof r.rulesHash === 'string' && ['agrees', 'override', 'flagged', 'rules'].includes(String(r.verdict))
}

export function readReview(root: string, pageid: number): QuestReview | null {
  const file = reviewPath(root, pageid)
  if (!existsSync(file)) return null
  const v: unknown = JSON.parse(readFileSync(file, 'utf8'))
  return looksLikeReview(v) ? v : null
}

/** Every review file; one that is not a review is named on stderr and left out. */
export function readQuestReviews(root: string): QuestReview[] {
  const dir = join(root, REVIEW_DIR)
  if (!existsSync(dir)) return []
  const out: QuestReview[] = []
  for (const name of readdirSync(dir).filter((n) => /^\d+\.json$/.test(n)).sort()) {
    try {
      const v: unknown = JSON.parse(readFileSync(join(dir, name), 'utf8'))
      if (looksLikeReview(v)) out.push(v)
      else console.error(`quest-review: ${name} is not a review file, left out`)
    } catch {
      console.error(`quest-review: ${name} is not JSON, left out`)
    }
  }
  return out
}

export function writeReview(root: string, r: QuestReview): void {
  mkdirSync(join(root, REVIEW_DIR), { recursive: true })
  writeFileSync(reviewPath(root, r.pageid), reviewJson(r), 'utf8')
}

// ---- override steps ---------------------------------------------------------------------------

class Ids {
  private seen = new Map<string, number>()
  private taken = new Set<string>()
  /** The rules' id (`questSteps.ts stepId`, `-2` for a repeat), or `given` when still free. */
  next(part: string | undefined, text: string, given?: string): string {
    if (given !== undefined && !this.taken.has(given)) return this.take(given)
    const id = stepId(part, text)
    let n = (this.seen.get(id) ?? 0) + 1
    while (this.taken.has(n === 1 ? id : `${id}-${String(n)}`)) n++
    this.seen.set(id, n)
    return this.take(n === 1 ? id : `${id}-${String(n)}`)
  }
  private take(id: string): string {
    this.taken.add(id)
    return id
  }
}

/**
 * A reading step's text: the paired rule step's (text-only differences do not count), except that a step the reading
 * words as another way ("Or give the Field Supplies to ...") keeps those words: the graph reads them (questStepTree.ts:
 * an alternative is no chain). The id stays the rule step's either way.
 */
function pairedText(read: string, rule: string | undefined): string {
  if (rule === undefined) return read
  return questWordedOtherWay(read) && !questWordedOtherWay(rule) ? read : rule
}

/** A paired rule step, unless an own step stands for it (its id): then the pairing is no pairing. */
const unclaimed = (r: QuestStep | undefined, claimed: ReadonlySet<string>): QuestStep | undefined => (r === undefined || claimed.has(r.id) ? undefined : r)

/**
 * A reading's steps as `QuestStep`s. A step the comparison paired with a rule step keeps that
 * step's id, text and part (text-only differences do not count), so a player's ticks survive;
 * a new step gets the rules' own id of its part and text. A stored override's own step (it has an
 * id: a ruling carried or re-cut) keeps its id, text and part whatever it pairs with now (2026-12-05:
 * a rule change that pairs it anew must not move a tick).
 */
export function toOverrideSteps(read: readonly ReaderStep[], rules: readonly QuestStep[], pairs: ReadonlyMap<number, number>): QuestStep[] {
  const ids = new Ids()
  const idOf = (s: ReaderStep): string | undefined => {
    const id = (s as Partial<QuestStep>).id
    return typeof id === 'string' ? id : undefined
  }
  // a rule step an own step stands for (its id) pairs with no other step: that step would take its id and text
  const claimed = new Set(read.map(idOf).filter((x) => x !== undefined))
  return read.map((s, i) => {
    const j = pairs.get(i)
    const own = idOf(s) === undefined ? undefined : (s as QuestStep)
    const r = own ? undefined : unclaimed(j === undefined ? undefined : rules[j], claimed)
    const { part: _p, text: _t, ...facts } = s
    const part = r ? r.part : s.part
    const text = pairedText(s.text, r?.text)
    const step: QuestStep = { ...facts, id: ids.next(part, text, own?.id ?? r?.id), order: i, text }
    if (part !== undefined) step.part = part
    // a reading has no container field: the rule step's stays (Warrior Epic, review 2026-12-10, e772890f6: the judged
    // steps dropped "container": "Red Scabbard" and listed it as a need of each of the three combines)
    if (r?.container !== undefined && step.container === undefined) step.container = r.container
    return step
  })
}

/** The override a reading makes: only the fields the comparison found different (D10). */
export function overrideFrom(f: ReadingFields, rules: QuestDetail, cmp: Comparison): QuestOverride {
  const fields = new Set<DiffField>(cmp.differences.map((d) => d.field))
  const o: QuestOverride = {}
  if (fields.has('steps') && f.steps) o.steps = toOverrideSteps(f.steps, rules.steps ?? [], cmp.pairs)
  for (const key of ['handIns', 'factionGates', 'prereqQuests', 'giverLoc', 'sayLines', 'spellings'] as const) {
    if (fields.has(key) && f[key] !== undefined) Object.assign(o, { [key]: f[key] })
  }
  return o
}

const nk = (s: string | undefined): string => (s === undefined ? '' : nameCore(s))
const gk = (g: QuestFactionGate | undefined): string => (g ? `${g.standing.toLowerCase()}|${nk(g.faction).replace(/[^a-z0-9]/g, '')}` : '')
const NPC_ACTS: ReadonlySet<string> = new Set(['give', 'talk', 'kill'])

/** A paired reading step's plain values the rule step lacks: a source NPC, a gate, a say, optional. */
function valuesOf(s: ReaderStep, r: QuestStep, p: StepFacts): void {
  if (s.npc && !r.npc && !NPC_ACTS.has(s.kind)) p.npc = s.npc
  if (s.gate && gk(s.gate) !== gk(r.gate)) p.gate = s.gate
  if (s.say && nk(s.say) !== nk(r.say)) p.say = s.say
  if (s.optional === true && r.optional !== true) p.optional = true
}

/** Its warn (where the rule step has none), note and label: they ride with the facts. */
function wordsOf(s: ReaderStep, r: QuestStep, p: StepFacts): void {
  if (s.warn && !r.warn) p.warn = s.warn
  if (s.note && nk(s.note) !== nk(r.note)) p.note = s.note
  if (s.role && !r.role) p.role = s.role
}

/** What one paired reading step states that its rule step lacks, as the bar weighs FACT (questReviewCompare.ts comparePair). */
function factsOf(s: ReaderStep, r: QuestStep, consumed: ReadonlySet<string>): StepFacts | undefined {
  const p: StepFacts = { id: r.id }
  valuesOf(s, r, p)
  wordsOf(s, r, p)
  const hits = newHits(s, r)
  if (hits.length > 0) p.factions = hits
  const yields = (s.receives ?? []).filter((x) => consumed.has(nk(x)) && !(r.receives ?? []).some((y) => nk(y) === nk(x)))
  if (yields.length > 0) p.receives = yields
  return Object.keys(p).length > 1 ? p : undefined
}

/**
 * The override a reading with no SERIOUS difference makes (audit 2026-12-05 D): its FACT fields only, as patches
 * that never replace a rule step. Quest-wide gates, prereqs, misspellings and a hand-in no rule step carries as
 * fields; a paired step's gate, faction hits, say, optional, source NPC and a yield a later step uses as
 * `stepFacts`, carried onto that rule step by id (`withStepFacts`).
 */
export function factPatch(f: ReadingFields, rules: QuestDetail, cmp: Comparison): QuestOverride {
  const facts = new Set<DiffField>(cmp.differences.filter((d) => d.severity === 'fact').map((d) => d.field))
  const o: QuestOverride = {}
  for (const key of ['handIns', 'factionGates', 'prereqQuests', 'spellings'] as const) {
    if (facts.has(key) && f[key] !== undefined) Object.assign(o, { [key]: f[key] })
  }
  const ruleSteps = rules.steps ?? []
  // every paired step, not only those with a FACT difference: a ruling's notes and labels ride with its facts
  if (f.steps) {
    const consumed = new Set(f.steps.flatMap((s) => [...(s.gives ?? []), ...(s.needs ?? [])].map((n) => nk(n.item))))
    const read = f.steps
    const stepFacts = [...cmp.pairs].flatMap(([i, j]) => factsOf(read[i], ruleSteps[j], consumed) ?? [])
    if (stepFacts.length > 0) o.stepFacts = stepFacts
  }
  return o
}

/** The override the bar lets a compared reading or ruling make: its steps on a SERIOUS difference, else its FACT patches. */
export function barOverride(f: ReadingFields, rules: QuestDetail, cmp: Comparison): QuestOverride {
  return hasSerious(cmp) ? overrideFrom(f, rules, cmp) : factPatch(f, rules, cmp)
}

/** One step's FACT patch: an NPC or label only where the step states none, factions joined by name (the patch's win),
 *  yields added, the note joined to the step's own (`joinNotes`). */
function patched(s: QuestStep, p: StepFacts): QuestStep {
  const { id: _id, factions, receives, npc, note, role, warn, ...rest } = p
  let out: QuestStep = { ...s, ...rest }
  if (npc !== undefined && s.npc === undefined) out.npc = npc
  if (role !== undefined && s.role === undefined) out.role = role
  if (note !== undefined) out.note = joinNotes(s.note, note)
  if (warn !== undefined && s.warn === undefined) out = withTriagedWarn({ ...out, warn })
  if (factions) {
    const key = (x: QuestStepFaction): string => nk(x.faction).replace(/[^a-z0-9]/g, '')
    const mine = new Set(factions.map(key))
    out.factions = [...(s.factions ?? []).filter((x) => !mine.has(key(x))), ...factions]
  }
  if (receives) out.receives = [...new Set([...(s.receives ?? []), ...receives])]
  return out
}

/** FACT patches onto the steps they name by id; a step no patch names is the same object. */
export function withStepFacts(steps: readonly QuestStep[], facts: readonly StepFacts[]): QuestStep[] {
  const byId = new Map(facts.map((p) => [p.id, p]))
  return steps.map((s) => {
    const p = byId.get(s.id)
    return p ? patched(s, p) : s
  })
}

// ---- into the pack (F4.4) ---------------------------------------------------------------------

export interface ApplyResult {
  details: QuestDetailIndex
  /** pages an override was applied to */
  applied: string[]
  /** pages whose override was read from another revision (or, for AI, other rules): not applied */
  stale: string[]
  /** pages whose override the rules now match: not applied, the file can become a stamp */
  retired: string[]
}

/** The pack's own rule (validate-data): a kill names its mob; a reading that names none is a loot or a plain step. */
function settledKind(s: QuestStep): QuestStep {
  if (s.kind !== 'kill' || s.npc) return s
  return { ...s, kind: s.receives?.length ? 'loot' : 'other' }
}

/** The pack's shape rules: a flag is true or absent, a field is stated or absent (no false, null, '' or []). */
function stated<T extends object>(o: T): T {
  const keep = ([, v]: [string, unknown]): boolean => v !== false && v !== null && v !== undefined && v !== '' && !(Array.isArray(v) && v.length === 0)
  return Object.fromEntries(Object.entries(o).filter(keep)) as T
}

/** A reading that names one faction twice on a step (the page pastes the receipt line twice) states it once. */
function factionsOnce(s: QuestStep): QuestStep {
  if (!s.factions) return s
  const seen = new Set<string>()
  const factions = s.factions.filter((f) => {
    const key = f.faction.toLowerCase()
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
  return factions.length === s.factions.length ? s : { ...s, factions }
}

function steadySteps(steps: readonly QuestStep[]): QuestStep[] {
  const ids = new Ids()
  return steps.map((s, i) => ({ ...factionsOnce(settledKind(stated(s))), order: i, id: ids.next(s.part, s.text, s.id) }))
}

/** The rules' misspellings with an override's claims over them: one per kind and page spelling, the claim winning. */
function joinSpellings(rules: QuestDetail['spellings'], claims: NonNullable<QuestDetail['spellings']>): NonNullable<QuestDetail['spellings']> {
  const key = (x: { kind: string; page: string }): string => `${x.kind}|${x.page.toLowerCase()}`
  const out = new Map((rules ?? []).map((x) => [key(x), x]))
  for (const x of claims) out.set(key(x), x)
  return [...out.values()]
}

function applyOne(d: QuestDetail, r: QuestReview): QuestDetail {
  // a misspelling claim joins the rules' own (an empty list is no claim and empties nothing); FACT patches ride on the rule steps
  const { spellings, stepFacts, ...o } = r.override ?? {}
  const emptied = new Set(Object.entries(o).filter(([, v]) => Array.isArray(v) && v.length === 0).map(([key]) => key))
  const stated = Object.fromEntries(Object.entries(o).filter(([key, v]) => v !== undefined && !emptied.has(key)))
  const out = Object.fromEntries(Object.entries({ ...d, ...stated, reviewRev: r.pageRev }).filter(([key]) => !emptied.has(key))) as QuestDetail
  if (out.steps && o.steps) out.steps = steadySteps(out.steps)
  else if (out.steps && stepFacts?.length) out.steps = withStepFacts(out.steps, stepFacts)
  if (o.steps !== undefined) out.stepsFrom = r.by ?? 'ai'
  if (spellings?.length) out.spellings = joinSpellings(d.spellings, spellings)
  return out
}

/** The rules already read everything the override states: its fields compare equal and its FACT patches change no step. */
function caughtUp(d: QuestDetail, o: QuestOverride): boolean {
  // a guide cut or an item not needed is no reading the rules could catch up with: it stands while the override does
  if (o.guideCuts?.length || o.notNeeded?.length || compareReading(o, d).differences.length > 0) return false
  const steps = d.steps ?? []
  return !o.stepFacts?.length || withStepFacts(steps, o.stepFacts).every((s, i) => sortedJson(s) === sortedJson(steps[i]))
}

function applicable(r: QuestReview, d: QuestDetail, rev: number | undefined): boolean {
  if (r.pageRev !== rev) return false
  return isHandOrLog(r) || r.rulesHash === rulesHash(d)
}

/**
 * Overrides into the rule-read details: for each page the most trusted override (log, owner, AI)
 * read at the cached revision (`revs`: pageid -> revision); an AI one also needs the rules it was
 * compared with. Stamps change nothing. PURE: `details` is not modified.
 */
export function applyQuestReviews(details: QuestDetailIndex, reviews: readonly QuestReview[], revs: Readonly<Record<string, number>>): ApplyResult {
  const res: ApplyResult = { details: { ...details }, applied: [], stale: [], retired: [] }
  const byPage = new Map<string, QuestReview[]>()
  for (const r of reviews) if (r.verdict === 'override' && r.override) byPage.set(r.page, [...(byPage.get(r.page) ?? []), r])
  for (const [page, list] of [...byPage].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    const d = details[page] as QuestDetail | undefined
    const pick = d && [...list].sort((a, b) => TRUST[b.by ?? 'ai'] - TRUST[a.by ?? 'ai']).find((r) => applicable(r, d, revs[String(r.pageid)]))
    if (!d || !pick?.override) res.stale.push(page)
    else if (caughtUp(d, pick.override)) res.retired.push(page)
    else {
      res.details[page] = applyOne(d, pick)
      res.applied.push(page)
    }
  }
  return res
}

/** One reading step's label and note onto its paired pack step: the step's own `role` stands, the notes join. Where the
 *  rules' steps are final (`ruled`), its warn too, triaged on the step (a danger kept, a tip joined to the note). */
function withReadingLabel(s: QuestStep, read: ReaderStep, ruled: boolean): QuestStep {
  const withRole = read.role === undefined || s.role !== undefined ? s : { ...s, role: read.role }
  const note = read.note === undefined ? withRole.note : joinNotes(withRole.note, read.note)
  const noted = note === withRole.note ? withRole : { ...withRole, note }
  return ruled && read.warn !== undefined && s.warn === undefined ? withTriagedWarn({ ...noted, warn: read.warn }) : noted
}

/**
 * A stored reading's `role` labels (READER.md: a line with nothing to link is an action, advice or story)
 * and `note`s (a fact the reader took out of the page's story, validated like a warn), and its `warn`s where the
 * rule-read steps are final (an `agrees` or a FACT patch under the bar, 2026-12-05), onto the final steps
 * it pairs with (the same pairing an override's ids use), read at the page's current revision only. A
 * step's own `role` stands; a note joins the step's own (`joinNotes`: one fact said once). Never an
 * override and never compared: the app reads the label before its own rules and shows the note as written
 * (src/shared/quests/questStepRole.ts). PURE: `details` is not modified.
 */
export function withReadingRoles(details: QuestDetailIndex, reviews: readonly QuestReview[], revs: Readonly<Record<string, number>>): QuestDetailIndex {
  const out: QuestDetailIndex = { ...details }
  for (const r of reviews) {
    const read = r.reading?.steps
    const d = out[r.page] as QuestDetail | undefined
    if (!read?.some((s) => s.role !== undefined || s.note !== undefined || s.warn !== undefined) || !d?.steps || r.pageRev !== revs[String(r.pageid)]) continue
    const steps = [...d.steps]
    // the rule-read steps are final (no override replaced them): a reading's warn has no other way onto them
    const ruled = d.stepsFrom !== 'ai' && d.stepsFrom !== 'owner' && d.stepsFrom !== 'log'
    let changed = false
    for (const [i, j] of compareReading({ steps: read }, d).pairs) {
      const next = withReadingLabel(steps[j], read[i], ruled)
      if (next === steps[j]) continue
      steps[j] = next
      changed = true
    }
    if (changed) out[r.page] = { ...d, steps }
  }
  return out
}
