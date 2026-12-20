// quests/questGuide.ts — the Quests tab's "Wiki guide" (owner, 2026-12-05: "please add in a button or tab or
// section a user can see the wiki guide"; Malkil: the text may be shown "as long as it's attributed"). A
// quest page's own text, from the committed quest cache (zero wiki requests), shown only when the player
// picks it: the steps stay the default (plan D24, amended that day).
//
// HOW IT SHIPS: scripts/vite/questGuidePlugin.ts reads the cache at build time and ships each page's text
// through `wikiTextSource` (the first pass: what only the wiki can draw is already gone) in
// QUEST_GUIDE_BUCKETS lazily loaded chunks, a page's chunk picked by `questGuideBucket(title)`. Nothing is
// loaded until a guide is opened, then only that page's chunk. The screen turns the text into blocks with
// `wikiTextBlocks` and the same options.

import type { WikiBlock, WikiTextOptions } from '../wikiText/wikiTextTypes'
import { wikiTextSource } from '../wikiText/wikiTextPrepass'
import { WIKI_TEXT_CHANGED } from '../wikiText/wikiTextCredit'
import { wikiTextBlocks } from '../wikiText/wikiTextBlocks'
import { wikiTextHinted } from '../wikiText/wikiTextHints'
import { wikiTextGroupLabels } from '../wikiText/wikiTextGroups'
import { withQuestGuideSteps } from './questGuideSteps'

/** The page's `questTopTable` header is left out: the quest page shows those facts as Start here. */
export const QUEST_GUIDE_OPTIONS: WikiTextOptions = { skipTable: /questTopTable/i }

/** A section that is the page's checklist, by its heading: "Checklist", and the names pages give it beside
 *  that ("Short Walkthrough/Checklist" on the Monk epic, "High-level Checklist", "Post-Revamp Checklist"). */
export const isQuestChecklistTitle = (title: string): boolean => /\bchecklists?\b/i.test(title)

/** A guide's text as the screen draws it: blocks, the page's hints, the step list of a page with no checklist
 *  read from its shape (questGuideSteps.ts; owner 2026-12-08, "it should be ALL guides"), and the checklist's
 *  group labels as headings (wikiTextGroups.ts; the same day, "conform to the formats of the mage one"). */
export function questGuideBlocks(text: string): readonly WikiBlock[] {
  const blocks = withQuestGuideSteps(wikiTextHinted(wikiTextBlocks(text, QUEST_GUIDE_OPTIONS)), isQuestChecklistTitle)
  return wikiTextGroupLabels(blocks, isQuestChecklistTitle)
}

/** The credit line's note of what changed, for a quest page. */
export const QUEST_GUIDE_CHANGED = `${WIKI_TEXT_CHANGED} The quest box at the top of the page is shown above as Start here.`

/** How many chunks the guide text ships in (about 230 KB each, 2026-12-05). */
export const QUEST_GUIDE_BUCKETS = 16

/** The chunk a quest page's text ships in: FNV-1a of the title, so the build and the app agree. */
export function questGuideBucket(title: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < title.length; i++) {
    h ^= title.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return h % QUEST_GUIDE_BUCKETS
}

/** One page in a chunk: its wiki page id, the revision read, the text after the first pass. */
export type QuestGuideRow = [pageId: number, rev: number, text: string]
/** A chunk: quest page title to its row. */
export type QuestGuideBucket = Record<string, QuestGuideRow>

export interface QuestGuidePage {
  title: string
  pageId: number
  rev: number
  text: string
}

export function questGuidePage(bucket: QuestGuideBucket | undefined, title: string): QuestGuidePage | undefined {
  const row = bucket?.[title]
  return row === undefined ? undefined : { title, pageId: row[0], rev: row[1], text: row[2] }
}

/** A cached quest page, as the build reads it. */
export interface QuestGuideInput {
  title: string
  pageId: number
  rev: number
  wikitext: string
}

/** What the guide shows where an owner override leaves a passage out (`QuestDetail.guideCuts`). */
export const QUEST_GUIDE_CUT_LINE = "''The app leaves out a passage of the page here: the quest does not need it. The wiki page still has it.''"

const lf = (s: string): string => s.replace(/\r\n/g, '\n')

/** The cuts that are not one whole passage of the page: empty, not on it, or on it more than once. */
export function questGuideCutFaults(wikitext: string, cuts: readonly string[] | undefined): string[] {
  const text = lf(wikitext)
  return (cuts ?? []).flatMap((raw) => {
    const c = lf(raw)
    const at = c.trim() === '' ? -1 : text.indexOf(c)
    if (at < 0) return [`guide cut not on the page: "${raw.slice(0, 60)}"`]
    return text.includes(c, at + 1) ? [`guide cut on the page more than once: "${raw.slice(0, 60)}"`] : []
  })
}

/** The page's text with each cut (a whole passage, verbatim) replaced by QUEST_GUIDE_CUT_LINE; a cut the text no longer
 *  holds changes nothing. Run on the raw wikitext, before the first pass. */
export function questGuideCut(wikitext: string, cuts: readonly string[] | undefined): string {
  let out = lf(wikitext)
  for (const raw of cuts ?? []) {
    const c = lf(raw)
    const at = c.trim() === '' ? -1 : out.indexOf(c)
    if (at >= 0) out = out.slice(0, at) + QUEST_GUIDE_CUT_LINE + out.slice(at + c.length)
  }
  return out
}

/** The chunks the build ships: every page with text left after the first pass, in its bucket. */
export function questGuideBuckets(pages: readonly QuestGuideInput[]): QuestGuideBucket[] {
  const out: QuestGuideBucket[] = Array.from({ length: QUEST_GUIDE_BUCKETS }, () => ({}))
  for (const p of pages) {
    const text = wikiTextSource(p.wikitext, QUEST_GUIDE_OPTIONS)
    const bucket = out[questGuideBucket(p.title)]
    if (text !== '' && bucket !== undefined) bucket[p.title] = [p.pageId, p.rev, text]
  }
  return out
}
