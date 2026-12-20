/**
 * The closed JSON shapes of the quest AI review (plan Q4 revised, D9 to D18): what a READER
 * subagent writes for one page, what a JUDGE subagent writes for a page whose reading contradicts
 * the rules, what the owner hands in by hand, and the log witness. Hand-rolled checkers (no schema
 * library): unknown keys, wrong types and values outside a closed list are each one fault line.
 * PURE. The briefs the subagents read: scripts/sources/quest-review/READER.md, JUDGE.md.
 */
import type { QuestFactionGate, QuestItemNeed, QuestLoc, QuestSayLine, QuestSpelling, QuestStep, QuestStepKind } from '../../src/shared/quests/types'

export const STEP_KINDS: readonly QuestStepKind[] = ['talk', 'give', 'kill', 'loot', 'get', 'buy', 'craft', 'faction', 'travel', 'other']
export const STANDINGS = ['Ally', 'Warmly', 'Kindly', 'Amiable', 'Indifferent', 'Apprehensive', 'Dubious', 'Threatening', 'Scowls'] as const
export const REASONS = ['prose', 'ambiguous', 'contradiction', 'missing', 'format'] as const
/** READER.md `spellings`: the kinds of name a reading may say the page misspells. */
export const SPELLING_KINDS: readonly QuestSpelling['kind'][] = ['item', 'npc', 'zone']
/** READER.md's `role` values: the same list as `QuestStep.role` (the two types are assigned to each other). */
export const STEP_ROLES: readonly NonNullable<QuestStep['role']>[] = ['action', 'advice', 'story']
export type ReviewReason = (typeof REASONS)[number]

/** One step as a reader or a judge writes it: a `QuestStep` without the ids and positions we compute. */
export interface ReaderStep {
  kind: QuestStepKind
  part?: string
  text: string
  npc?: string
  zone?: string
  gives?: QuestItemNeed[]
  receives?: string[]
  needs?: QuestItemNeed[]
  gate?: QuestFactionGate
  coin?: string
  say?: string
  optional?: boolean
  /** steps sharing a number can be done in any order (QuestStep.group): an owner override states it ("The next three
   *  steps can be done in any order", Call for Aid); never compared on the bar beyond MINOR */
  group?: number
  /** standing changes the page states for this step (plan D20): its receipt lines; `amount` signed, only when stated */
  factions?: { faction: string; up: boolean; amount?: number }[]
  /** a danger the page states for this step, in a few of its own words (at most 120 characters); never advice */
  warn?: string
  /** a fact for this step that is no danger, often taken out of the page's story (a time, a spawn, a
   *  condition, a place detail: "inside the Lion's Mane"), in the page's own words, at most 120 characters
   *  (checked like `warn`). Never compared with the rules; the pack carries it onto the paired step. */
  note?: string
  /** a line naming no NPC or item to link: something the player does, a caution / tip / condition (the
   *  app shows advice as a step's quiet note, never as a step), or only the page's story (no step, no
   *  note). Never compared with the rules; the pack carries it onto the paired step (`withReadingRoles`,
   *  questReviewStore.ts). */
  role?: QuestStep['role']
}

/** The fields a review may state; an absent field is no claim, an empty list is "none". */
export interface ReadingFields {
  steps?: ReaderStep[]
  handIns?: QuestItemNeed[]
  factionGates?: QuestFactionGate[]
  prereqQuests?: string[]
  giverLoc?: QuestLoc
  sayLines?: QuestSayLine[]
  /** the page is a list of options, not steps (owner overrides only; `QuestDetail.options`) */
  options?: boolean
  /** passages of the page the Wiki guide leaves out, whole and verbatim (owner overrides only; `QuestDetail.guideCuts`) */
  guideCuts?: string[]
  /** catalog required items the quest does not need (owner overrides only; `QuestDetail.notNeeded`) */
  notNeeded?: string[]
  /** names the page misspells and the record of our data each means (READER.md; questReviewValidate.ts
   *  holds each to the page, our data and questResolve.ts `spellingClose`). Additive, never judged alone. */
  spellings?: QuestSpelling[]
}

/** What a reader subagent writes to `out/<pageid>.json`. */
export interface ReaderOutput {
  page: string
  pageRev: number
  steps: ReaderStep[]
  handIns: QuestItemNeed[]
  factionGates: QuestFactionGate[]
  prereqQuests: string[]
  giverLoc?: QuestLoc
  /** names the page misspells (READER.md); optional, so a reading stored before it came in still checks */
  spellings?: QuestSpelling[]
  /** what on the page is ambiguous, contradictory or missing, one line each */
  problems: string[]
  /** the page change that would let the rules read it (D18: an additive reading becomes the override directly) */
  wikiFix?: string
}

/** What a judge subagent writes to `final/<pageid>.json`. */
export interface JudgeOutput {
  page: string
  pageRev: number
  /** override: `final` replaces the rules' fields; rules: the rules read the page right; flagged: only play settles it */
  verdict: 'override' | 'rules' | 'flagged'
  final?: ReadingFields
  reason?: ReviewReason
  note: string
  wikiFix?: string
  /** the final reading rests on the log witness (D17): `evidence` quotes its lines */
  restsOnWitness?: boolean
  evidence?: string[]
}

/** A hand-written override (D15, `quest-review.mts owner --file=`). */
export interface OwnerInput {
  override: ReadingFields
  reason: ReviewReason
  note: string
  wikiFix?: string
  by?: 'owner' | 'log'
  evidence?: string[]
}

/** The player's own log for one quest (D17, F4.9 writes it later): `witness/<pageid>.json`. */
export interface WitnessStep {
  npc?: string
  zone?: string
  said?: string[]
  offered?: QuestItemNeed[]
  given?: string[]
  factions?: { faction: string; line: string }[]
  experience?: boolean
}
export interface Witness {
  page?: string
  giver?: string
  zone?: string
  steps?: WitnessStep[]
  lines?: string[]
}

// ---- the checker ------------------------------------------------------------------------------

type Check = (v: unknown, path: string, faults: string[]) => void
type Field = [Check, 'req' | 'opt']

const show = (v: unknown): string => (typeof v === 'string' ? JSON.stringify(v) : Array.isArray(v) ? 'a list' : v === null ? 'null' : typeof v)

const str: Check = (v, p, f) => {
  if (typeof v !== 'string' || v.trim() === '') f.push(`${p}: expected a non-empty string, got ${show(v)}`)
}
const num: Check = (v, p, f) => {
  if (typeof v !== 'number' || !Number.isFinite(v)) f.push(`${p}: expected a number, got ${show(v)}`)
}
const posInt: Check = (v, p, f) => {
  if (typeof v !== 'number' || !Number.isInteger(v) || v < 1) f.push(`${p}: expected a whole number of 1 or more, got ${show(v)}`)
}
const nonZeroInt: Check = (v, p, f) => {
  if (typeof v !== 'number' || !Number.isInteger(v) || v === 0) f.push(`${p}: expected a whole number other than 0, got ${show(v)}`)
}
const bool: Check = (v, p, f) => {
  if (typeof v !== 'boolean') f.push(`${p}: expected true or false, got ${show(v)}`)
}
const oneOf =
  (values: readonly string[]): Check =>
  (v, p, f) => {
    if (typeof v !== 'string' || !values.includes(v)) f.push(`${p}: ${show(v)} is not one of ${values.join('|')}`)
  }
const arr =
  (item: Check): Check =>
  (v, p, f) => {
    if (!Array.isArray(v)) {
      f.push(`${p}: expected a list, got ${show(v)}`)
      return
    }
    v.forEach((x, i) => {
      item(x, `${p}[${String(i)}]`, f)
    })
  }

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

function obj(spec: Record<string, Field>): Check {
  return (v, p, f) => {
    if (!isRecord(v)) {
      f.push(`${p || 'top'}: expected an object, got ${show(v)}`)
      return
    }
    const at = (k: string): string => (p ? `${p}.${k}` : k)
    for (const k of Object.keys(v)) if (!(k in spec)) f.push(`${at(k)}: unknown key`)
    for (const [k, [check, need]] of Object.entries(spec)) {
      if (v[k] === undefined) {
        if (need === 'req') f.push(`${at(k)}: missing`)
        continue
      }
      check(v[k], at(k), f)
    }
  }
}

const need = obj({ item: [str, 'req'], count: [posInt, 'opt'] })
const gate = obj({ faction: [str, 'opt'], standing: [oneOf(STANDINGS), 'req'], text: [str, 'req'] })
const loc = obj({ y: [num, 'req'], x: [num, 'req'], z: [num, 'opt'] })
const sayLine = obj({ npc: [str, 'opt'], say: [str, 'req'], reply: [str, 'opt'] })
const stepFaction = obj({ faction: [str, 'req'], up: [bool, 'req'], amount: [nonZeroInt, 'opt'] })
const spelling = obj({ kind: [oneOf(SPELLING_KINDS), 'req'], page: [str, 'req'], means: [str, 'req'] })
const STEP_SPEC: Record<string, Field> = {
  kind: [oneOf(STEP_KINDS), 'req'],
  part: [str, 'opt'],
  text: [str, 'req'],
  npc: [str, 'opt'],
  zone: [str, 'opt'],
  gives: [arr(need), 'opt'],
  receives: [arr(str), 'opt'],
  needs: [arr(need), 'opt'],
  gate: [gate, 'opt'],
  coin: [str, 'opt'],
  say: [str, 'opt'],
  optional: [bool, 'opt'],
  group: [posInt, 'opt'],
  factions: [arr(stepFaction), 'opt'],
  warn: [str, 'opt'],
  note: [str, 'opt'],
  role: [oneOf(STEP_ROLES), 'opt']
}
const step = obj(STEP_SPEC)
/** An owner step may name the stored step it stands for (`id`): it keeps that id and its own text (questReviewStore.ts
 *  `toOverrideSteps`), so a hand-written override never re-pairs a tick key to another step's text. A reader writes none.
 *  It may state the step's own `loc` (`QuestStep.loc`, the page's numbers only: questReviewValidate.ts `locFault`), for two
 *  NPCs of one name the NPC record cannot tell apart (Monk Epic's mad Kaiaren in the ruins, sane Kaiaren at the lake hut). */
const ownerStep = obj({ ...STEP_SPEC, id: [str, 'opt'], loc: [loc, 'opt'] })
const fieldsOf = (stepCheck: Check): Check =>
  obj({
    steps: [arr(stepCheck), 'opt'],
    handIns: [arr(need), 'opt'],
    factionGates: [arr(gate), 'opt'],
    prereqQuests: [arr(str), 'opt'],
    giverLoc: [loc, 'opt'],
    sayLines: [arr(sayLine), 'opt'],
    options: [bool, 'opt'],
    guideCuts: [arr(str), 'opt'],
    notNeeded: [arr(str), 'opt'],
    spellings: [arr(spelling), 'opt']
  })
const fields = fieldsOf(step)

const reader = obj({
  page: [str, 'req'],
  pageRev: [posInt, 'req'],
  steps: [arr(step), 'req'],
  handIns: [arr(need), 'req'],
  factionGates: [arr(gate), 'req'],
  prereqQuests: [arr(str), 'req'],
  giverLoc: [loc, 'opt'],
  spellings: [arr(spelling), 'opt'],
  problems: [arr(str), 'req'],
  wikiFix: [str, 'opt']
})

const judge = obj({
  page: [str, 'req'],
  pageRev: [posInt, 'req'],
  verdict: [oneOf(['override', 'rules', 'flagged']), 'req'],
  final: [fields, 'opt'],
  reason: [oneOf(REASONS), 'opt'],
  note: [str, 'req'],
  wikiFix: [str, 'opt'],
  restsOnWitness: [bool, 'opt'],
  evidence: [arr(str), 'opt']
})

const owner = obj({
  override: [fieldsOf(ownerStep), 'req'],
  reason: [oneOf(REASONS), 'req'],
  note: [str, 'req'],
  wikiFix: [str, 'opt'],
  by: [oneOf(['owner', 'log']), 'opt'],
  evidence: [arr(str), 'opt']
})

const witnessStep = obj({
  npc: [str, 'opt'],
  zone: [str, 'opt'],
  said: [arr(str), 'opt'],
  offered: [arr(need), 'opt'],
  given: [arr(str), 'opt'],
  factions: [arr(obj({ faction: [str, 'req'], line: [str, 'req'] })), 'opt'],
  experience: [bool, 'opt']
})
const witness = obj({ page: [str, 'opt'], giver: [str, 'opt'], zone: [str, 'opt'], steps: [arr(witnessStep), 'opt'], lines: [arr(str), 'opt'] })

export type Checked<T> = { ok: true; value: T } | { ok: false; faults: string[] }

function run<T>(check: Check, json: unknown, extra?: (v: T, faults: string[]) => void): Checked<T> {
  const faults: string[] = []
  check(json, '', faults)
  if (faults.length === 0 && extra) extra(json as T, faults)
  return faults.length === 0 ? { ok: true, value: json as T } : { ok: false, faults }
}

export const checkReaderOutput = (json: unknown): Checked<ReaderOutput> => run<ReaderOutput>(reader, json)

/** An override names its fields, its reason and its wiki fix; a flag names its reason. */
export const checkJudgeOutput = (json: unknown): Checked<JudgeOutput> =>
  run<JudgeOutput>(judge, json, (v, f) => {
    if (v.verdict === 'override' && (v.final === undefined || Object.keys(v.final).length === 0)) f.push('final: an override states at least one field')
    if (v.verdict === 'override' && v.wikiFix === undefined) f.push('wikiFix: an override says what to change on the page')
    if (v.verdict !== 'rules' && v.reason === undefined) f.push(`reason: missing for verdict ${v.verdict}`)
    if (v.restsOnWitness === true && (v.evidence ?? []).length === 0) f.push('evidence: a reading that rests on the witness quotes its lines')
  })

export const checkOwnerInput = (json: unknown): Checked<OwnerInput> =>
  run<OwnerInput>(owner, json, (v, f) => {
    if (Object.keys(v.override).length === 0) f.push('override: states at least one field')
    if (v.by === 'log' && (v.evidence ?? []).length === 0) f.push('evidence: a log override quotes its lines')
  })

export const checkWitness = (json: unknown): Checked<Witness> => run<Witness>(witness, json)
export const checkReadingFields = (json: unknown): Checked<ReadingFields> => run<ReadingFields>(fields, json)

/** The reading's fields, without the page, revision and problems. */
export function readingFields(r: ReaderOutput): ReadingFields {
  const out: ReadingFields = { steps: r.steps, handIns: r.handIns, factionGates: r.factionGates, prereqQuests: r.prereqQuests }
  if (r.giverLoc) out.giverLoc = r.giverLoc
  if (r.spellings) out.spellings = r.spellings
  return out
}
