// scripts/sources/questObservations.ts — THE OWNER'S OBSERVATIONS STORE (owner, 2026-12-08: "this needs to not get erased
// by updates to the wiki unless someone puts it on the wiki"). One file per quest page,
// scripts/sources/quest-observations/<pageId>.json: what he saw in his own log that the wiki does not say (a measured time,
// an EQL difference: "On EQL, answer 'no' to 'are you an illusion?'"), each keyed to its step by NPC, kind and item (never
// a line index or the wiki revision, so a page edit leaves it alone), with its source and a `retireWhen`: text (or
// `/regex/flags`) that, once the wiki page holds it, means the wiki says it now. build-quest-pack.mts packs every entry
// not retired into the quest's detail (`observed`, shown on the step: shared/quests/questPageWarns.ts `questAddObserved`) and prints the
// retired ones and those whose step key matches nothing on the page; neither is ever deleted from the store here (a
// person removes a retired entry by hand). The review's AI overrides (quest-review/) are keyed to the wiki revision and go
// stale on an edit; these do not.

import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { questTalkNpcKey } from '../../src/shared/quests/questTalk'
import { questWikitext } from './questPackInputs'
import type { QuestDetail, QuestObservation } from '../../src/shared/quests/types'

export const OBSERVATIONS_DIR = 'scripts/sources/quest-observations'

/** What the store reads of a detail (the slim form or the full). */
type PageDetail = Pick<QuestDetail, 'pageId' | 'sayLines' | 'observed'> & { steps?: readonly { npc?: string }[] }

export interface QuestObservationEntry extends QuestObservation {
  /** text, or `/regex/flags`, that once on the wiki page retires the entry */
  retireWhen: string
}

export interface QuestObservationFile {
  pageId: number
  /** the page's title when written (the page id is the key: a rename keeps it) */
  page: string
  observations: QuestObservationEntry[]
}

const isEntry = (v: unknown): v is QuestObservationEntry => {
  const o = v as Partial<QuestObservationEntry> | null
  return typeof o === 'object' && o !== null && typeof o.step?.npc === 'string' && typeof o.source === 'string' && typeof o.retireWhen === 'string'
}

/** The store's files, each checked; a malformed one is reported and left out, never rewritten. */
export function readQuestObservations(root: string): QuestObservationFile[] {
  const dir = join(root, OBSERVATIONS_DIR)
  if (!existsSync(dir)) return []
  const out: QuestObservationFile[] = []
  for (const name of readdirSync(dir).filter((n) => /^\d+\.json$/.test(n)).sort()) {
    const v = JSON.parse(readFileSync(join(dir, name), 'utf8')) as Partial<QuestObservationFile>
    if (typeof v.pageId === 'number' && Array.isArray(v.observations) && v.observations.every(isEntry)) out.push(v as QuestObservationFile)
    else console.error(`quest-observations: ${name} is not an observations file, left out`)
  }
  return out
}

/** Whether the wiki page now holds an entry's `retireWhen`. */
export function questObservationRetired(e: Pick<QuestObservationEntry, 'retireWhen'>, wikitext: string): boolean {
  const re = /^\/(.+)\/([a-z]*)$/.exec(e.retireWhen)
  return re === null ? wikitext.toLowerCase().includes(e.retireWhen.toLowerCase()) : new RegExp(re[1], re[2]).test(wikitext)
}

/** Whether a step key names an NPC the page has: a step's, or one its say lines speak to or greet. */
function keyMatches(e: QuestObservationEntry, d: PageDetail): boolean {
  const key = questTalkNpcKey(e.step.npc)
  const said = (d.sayLines ?? []).flatMap((l) => [l.npc, /^hail,?\s+(.+?)[.!]?$/i.exec(l.say.trim())?.[1], l.greet])
  return [...(d.steps ?? []).map((s) => s.npc), ...said].some((n) => n !== undefined && questTalkNpcKey(n) === key)
}

export interface QuestObservationReport {
  /** `<page>: <note>` for each entry the wiki now says (left out of the pack, kept in the store) */
  retired: string[]
  /** `<page>: <npc>` for each entry whose step key matches nothing on the page, or whose page has no detail (packed anyway) */
  unmatched: string[]
}

/**
 * The store into the details: every entry not retired is the detail's `observed` (whatever the page's revision), the
 * retired ones and the unmatched ones reported. `wikitextOf` is the cached page text by page id.
 */
export function applyQuestObservations<D extends PageDetail>(files: readonly QuestObservationFile[], details: Record<string, D>, wikitextOf: (pageId: number) => string | undefined): QuestObservationReport {
  const report: QuestObservationReport = { retired: [], unmatched: [] }
  const byId = new Map(Object.entries(details).flatMap(([page, d]) => (d.pageId === undefined ? [] : [[d.pageId, page] as const])))
  for (const f of files) {
    const page = byId.get(f.pageId)
    if (page === undefined) {
      report.unmatched.push(...f.observations.map((e) => `${f.page} (page ${String(f.pageId)}, no detail): ${e.step.npc}`))
      continue
    }
    const text = wikitextOf(f.pageId) ?? ''
    const kept: QuestObservation[] = []
    for (const e of f.observations) {
      if (questObservationRetired(e, text)) {
        report.retired.push(`${page}: ${e.note ?? `${String(e.minutes ?? '')} min`} (the wiki now says "${e.retireWhen}")`)
        continue
      }
      if (!keyMatches(e, details[page])) report.unmatched.push(`${page}: ${e.step.npc}`)
      const { retireWhen: _r, ...shown } = e
      kept.push(shown)
    }
    if (kept.length > 0) details[page] = { ...details[page], observed: kept }
  }
  return report
}

/** The store into a built pack's details (build-quest-pack.mts, and the pack's own test): the report to print. */
export function packQuestObservations(details: Record<string, PageDetail>, root: string): QuestObservationReport {
  return applyQuestObservations(readQuestObservations(root), details, (id) => questWikitext(root, id) ?? undefined)
}
