// quests/questGuideSteps.ts — the step list of a quest page that has no checklist of its own (owner, 2026-12-08:
// "it should be ALL guides, not just the epic ones, if any quest has a guide we need to fix it"). The page's own
// structure comes first: a section named as a checklist, or the wiki's checkbox list (wikiTextBlocks.ts
// `check`). Only a page with neither gets its step list read from its shape: the top section, other than one
// that is never steps (Reward, Notes, Related, See also, Dialogue ...), holding the longest list of lines that
// mostly say what to do ("Kill ...", "Give ...", "Obtain ..."). Its bullet and numbered lists are then marked
// `check`, so the guide draws them as the Magician epic's checklist (rows with rings, group headings, done marks
// where a line ties to a step). Pure. Measured on the cached quest pages (scripts/community/quest-guide-survey.mts).

import { runsText, wikiTextSections, type WikiSection } from '../wikiText/wikiTextHints'
import type { WikiBlock, WikiList } from '../wikiText/wikiTextTypes'

/** Sections that are never the steps: what the quest gives, notes, links elsewhere, what is said, what it asks first. */
export const QUEST_GUIDE_NOT_STEPS =
  /rewards?|\bnotes?\b|\btips?\b|trivia|history|\blore\b|background|\bstory\b|related|see also|references|external links|known uses|^experience|^faction|dialog|require|prereq/i

/** A line that says what to do: it starts with doing (an "(optional)" or a number first is fine). */
const ACTION =
  /^(?:\(?optional\)?:?\s*|\d+[.)]\s*)?(?:get|obtain|loot|kill|slay|defeat|give|hand|turn|take|bring|talk|speak|say|hail|tell|ask|go|travel|run|head|find|locate|return|combine|forage|fish|buy|purchase|collect|gather|receive|deliver|craft|make|create|use|click|camp|spawn|wait|visit|port|zone|cast|summon|pick|equip|track|follow|enter|search|complete|do|acquire|retrieve|sell|trade|show|read|open|place|put|move|walk|swim|climb|pay)\b/i

/** A section's step-list lines (bullets and numbers, nested too) and how many of them say what to do. */
function stepLines(s: WikiSection): { lines: number; actions: number } {
  let lines = 0
  let actions = 0
  const walk = (l: WikiList): void => {
    for (const it of l.items) {
      if (l.kind !== 'dl' && it.runs.length > 0) {
        lines++
        if (ACTION.test(runsText(it.runs).trim())) actions++
      }
      it.sub.forEach(walk)
    }
  }
  for (const b of s.blocks) if (b.k === 'list' && b.list.kind !== 'dl') walk(b.list)
  return { lines, actions }
}

/** The fewest lines, and the share of them that say what to do, for a list to be read as the steps. */
const MIN_LINES = 2
const MIN_ACTION_SHARE = 0.4

/** The title of the section read as the page's steps, or undefined (the page has a checklist, or no list reads
 *  as steps). */
export function questGuideStepSection(blocks: readonly WikiBlock[], isChecklistTitle: (title: string) => boolean): string | undefined {
  const sections = wikiTextSections(blocks)
  if (sections.some((s) => isChecklistTitle(s.title)) || blocks.some((b) => (b.k === 'list' || b.k === 'p') && b.check === true)) return undefined
  let best: { title: string; lines: number } | undefined
  for (const s of sections) {
    if (QUEST_GUIDE_NOT_STEPS.test(s.title)) continue
    const n = stepLines(s)
    if (n.lines < MIN_LINES || n.actions < n.lines * MIN_ACTION_SHARE || n.lines <= (best?.lines ?? 0)) continue
    best = { title: s.title, lines: n.lines }
  }
  return best?.title
}

/** The blocks with the step section's bullet and numbered lists marked `check` (header comment); the same array
 *  when the page has a checklist or no step list. */
export function withQuestGuideSteps(blocks: readonly WikiBlock[], isChecklistTitle: (title: string) => boolean): readonly WikiBlock[] {
  const title = questGuideStepSection(blocks, isChecklistTitle)
  if (title === undefined) return blocks
  const top = Math.min(...blocks.map((b) => (b.k === 'h' ? b.level : Number.POSITIVE_INFINITY)))
  let current = ''
  return blocks.map((b) => {
    if (b.k === 'h' && b.level === top) current = runsText(b.runs).trim()
    return current === title && b.k === 'list' && b.list.kind !== 'dl' ? { ...b, check: true as const } : b
  })
}
