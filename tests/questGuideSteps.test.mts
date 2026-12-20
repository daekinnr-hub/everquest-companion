// The step list of a quest page with no checklist of its own, read from its shape (src/shared/quests/
// questGuideSteps.ts; owner, 2026-12-08: "it should be ALL guides, not just the epic ones"). Over pages frozen
// from the cache on 2026-12-14 (tests/fixtures/wiki/quests), so a row count is a fact about the copy, not a pin
// the next wiki edit moves: a Walkthrough of steps (The Gnoll Slayer, page-15293), a "Summary" (Respecialization,
// page-15456), a "Concise Version" (The Velium Focus, page-15656) read as steps; a walkthrough list of faction
// lines (Blood Ink, page-15381) or of item names (Cindl's Polar Bear Collection, page-15327) not; a page with its
// own checklist (Magician epic, page-15194) or the wiki's checkbox list (Ranger epic, page-15200) never read by
// shape.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { QUEST_GUIDE_OPTIONS, isQuestChecklistTitle, questGuideBlocks } from '../src/shared/quests/questGuide.ts'
import { checklistSections, questGuideCheckRows } from '../src/shared/quests/questGuideChecklist.ts'
import { QUEST_GUIDE_NOT_STEPS, questGuideStepSection } from '../src/shared/quests/questGuideSteps.ts'
import { wikiTextBlocks } from '../src/shared/wikiText/wikiTextBlocks.ts'
import { runsText, wikiTextHinted } from '../src/shared/wikiText/wikiTextHints.ts'
import type { WikiBlock } from '../src/shared/wikiText/wikiTextTypes.ts'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const page = (id: number): string => readFileSync(join(ROOT, `tests/fixtures/wiki/quests/page-${String(id)}.wikitext`), 'utf8')
const plain = (id: number): WikiBlock[] => wikiTextHinted(wikiTextBlocks(page(id), QUEST_GUIDE_OPTIONS))
const section = (id: number): string | undefined => questGuideStepSection(plain(id), isQuestChecklistTitle)
const rows = (id: number): string[] => [...questGuideCheckRows(questGuideBlocks(page(id)))].map((it) => runsText(it.runs))

test('a list of steps under any name is the checklist: Walkthrough, Summary, Concise Version', () => {
  assert.equal(section(15293), 'Walkthrough')
  assert.deepEqual(rows(15293).slice(0, 3), ['Head to Splitpaw Lair', 'Kill a one-eyed gnoll', "Loot a Gnoll's Eye"])
  assert.equal(section(15456), 'Summary')
  assert.equal(rows(15456).length, 3)
  assert.equal(section(15656), 'Concise Version')
  assert.equal(rows(15656).length, 19)
  // the section opens as the checklist does
  assert.deepEqual([...checklistSections(questGuideBlocks(page(15293)))], ['Walkthrough'])
})

test('a list that does not say what to do is no step list: faction lines, item names', () => {
  assert.equal(section(15381), undefined)
  assert.equal(section(15327), undefined)
  assert.deepEqual(rows(15381), [])
})

test("the page's own structure first: a named checklist or the wiki's checkbox list is never replaced by a guess", () => {
  assert.equal(section(15194), undefined)
  assert.equal(section(15200), undefined)
  // and those pages read as before: the Magician epic's 36 lines, 35 rows ("... until you have the:" is a lead-in)
  assert.equal(rows(15194).length, 35)
})

test('sections that are never steps', () => {
  for (const t of ['Reward', 'Rewards', 'Notes', 'Related Quests', 'See Also', 'Experience & Faction Gains', 'Dialogue', 'Faction Requirements', 'Trivia', 'History', 'Lore']) assert.ok(QUEST_GUIDE_NOT_STEPS.test(t), t)
  for (const t of ['Walkthrough', 'Summary', 'Steps', 'Quest Steps', 'Turn-ins', 'Instructions']) assert.ok(!QUEST_GUIDE_NOT_STEPS.test(t), t)
})
