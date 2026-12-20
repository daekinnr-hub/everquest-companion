/**
 * A page of several quests, each in its own `==` section with its own checklist, where one section has
 * no checklist: that section's walkthrough is read for its steps. PURE.
 *
 * Monk Shackle Quests (2026-12-17, owner yes): Quest No. 0 (Dust) is a prose hand-in ("Give the summons to
 * Grand Master Glox") and the other six sections each carry a `{{CheckboxList}}`. A page with any
 * checklist read only its checklists, so the Dust part was lost. Such a section's hand-in whose thing no
 * name reads ("the summons": no item page) is kept in the page's words, as a checklist line would be.
 *
 * Only on a page where two `==` sections or more hold a checklist and each of them names a quest of the page, not the
 * page itself ("Highlights", "Checklist"): measured 2026-12-18 on the quest cache, 8 pages hold two checklisted
 * sections, 6 of them so. A section is left alone when its title says it is about the page (walkthrough, notes, rewards,
 * related quests, ...), or when what it reads hands in or yields an item a checklist step already names: it
 * then retells a part the checklists have (Molds of Ro Armor's one section per mold).
 */
import type { QuestStep } from '../../src/shared/quests/types'
import { stepId } from '../../src/shared/quests/questStepId'
import type { ChecklistLine } from './questChecklist'
import { shown } from './questChecklist'
import { clipText } from './questSteps'
import type { StepSeeds } from './questSteps'
import { stepsFromWalkthrough } from './questWalkthrough'

const H2_RE = /^\s*==(?!=)\s*(.+?)\s*==(?!=)\s*(.*)$/
const OPEN_RE = /\{\{\s*CheckboxList\s*\}\}/gi
/** Sections about the page, not a quest of it. */
const ABOUT_PAGE_RE =
  /\b(?:walk\s*through|check\s*(?:list|box)|summary|overview|requirements?|rewards?|notes?|general|information|info|related|references?|links?|see also|ooc|tips?|strategy|faction|tradeskills?|lore|history|background|dialogue|trivia|comments?|credits|gallery|highlights|items?)\b/i

interface Section {
  title: string
  text: string
  /** checklist blocks that open before this section */
  blocksBefore: number
  /** checklist blocks that open inside it */
  blocks: number
}

function sectionsOf(wikitext: string): Section[] {
  const out: Section[] = []
  let blocks = 0
  let cur: Section | undefined
  for (const line of wikitext.replace(/\r\n/g, '\n').split('\n')) {
    const h = H2_RE.exec(line)
    if (h) {
      cur = { title: shown(h[1]), text: '', blocksBefore: blocks, blocks: 0 }
      out.push(cur)
    }
    const opens = (line.match(OPEN_RE) ?? []).length
    blocks += opens
    if (cur === undefined) continue
    cur.blocks += opens
    if (!h) cur.text += `${line}\n`
  }
  return out
}

const itemsOf = (s: QuestStep): string[] => [...(s.gives ?? []).map((g) => g.item), ...(s.needs ?? []).map((n) => n.item), ...(s.receives ?? [])].map((i) => i.toLowerCase())

/** The checklist block each step was read from: the block of the line its text is, else the step's before it. */
function blocksOfSteps(steps: readonly QuestStep[], lines: readonly ChecklistLine[]): number[] {
  const byText = new Map<string, number>()
  for (const l of lines) {
    const text = clipText(shown(l.raw))
    if (!byText.has(text)) byText.set(text, l.block)
  }
  let last = 0
  return steps.map((s) => (last = byText.get(s.text) ?? last))
}

/**
 * The checklist's steps with each checklist-less quest section's walkthrough steps put in at its place on
 * the page, each step of a section in the part named by the section's title. `order` renumbered.
 */
export function withSectionWalkthroughs(steps: readonly QuestStep[], lines: readonly ChecklistLine[], wikitext: string, seeds: StepSeeds): QuestStep[] {
  const sections = sectionsOf(wikitext)
  const listed = sections.filter((s) => s.blocks > 0)
  // the page is one `==` section per quest: two or more checklisted ones, none of them about the page ("Highlights", "Checklist")
  if (listed.length < 2 || listed.some((s) => ABOUT_PAGE_RE.test(s.title))) return [...steps]
  const named = new Set(steps.flatMap(itemsOf))
  const ids = new Set(steps.map((s) => s.id))
  const blocks = blocksOfSteps(steps, lines)
  const out = [...steps]
  let added = 0
  for (const section of sections) {
    if (section.blocks > 0 || ABOUT_PAGE_RE.test(section.title)) continue
    const read = stepsFromWalkthrough(section.text, seeds, { unreadGives: true })
    if (read.length === 0 || read.some((s) => itemsOf(s).some((i) => named.has(i)))) continue
    const own = read.map((s) => {
      let id = stepId(section.title, s.text)
      for (let n = 2; ids.has(id); n++) id = `${stepId(section.title, s.text)}-${String(n)}`
      ids.add(id)
      return { ...s, id, part: section.title }
    })
    const at = blocks.findIndex((b) => b >= section.blocksBefore)
    out.splice(at < 0 ? out.length : at + added, 0, ...own)
    added += own.length
  }
  return out.map((s, order) => ({ ...s, order }))
}
