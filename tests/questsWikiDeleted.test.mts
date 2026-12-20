// questsWikiDeleted — quest pages the wiki tags {{Delete}} (QuestDetail.wikiDeleted): the mark's words
// (shared/quests/questWikiDeleted.ts); a tag that GIVES a reason is hidden from the browse list, its
// counts and facets unless "Show not in game" is on (questBrowse.ts `showWikiDeleted`) and never offered
// under "Used by" (questGraphView.ts `questUsedBy`); a bare tag stays listed, marked. Owner, 2026-12-02:
// hide by default, with a toggle to show them; the coordinator's split: bare tags stay visible.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { EMPTY_QUEST_FILTERS, browseQuests, questFacets, questFiltersActive, questGoneMark, sanitizeQuestFilters, type QuestFilters } from '../src/shared/quests/questBrowse'
import { questUsedBy } from '../src/shared/quests/questGraphView'
import {
  QUEST_WIKI_DELETED_DEFAULT,
  QUEST_GONE_MARK as GONE,
  QUEST_WIKI_DELETED_MARK as MARK,
  questHiddenByDefault,
  questIsWikiDeleted,
  questWikiDeletedHasReason,
  questWikiDeletedLabel,
  questWikiDeletedReason
} from '../src/shared/quests/questWikiDeleted'
import type { QuestDetailIndex, QuestItemIndex } from '../src/shared/quests/types'
import type { QuestEntry } from '../src/shared/types'

const quest = (page: string, over: Partial<QuestEntry> = {}): QuestEntry => ({ name: page, page, eraTag: 'Classic', startZone: 'Qeynos Hills', ...over })

const QUESTS: QuestEntry[] = [
  quest('Live Quest', { rewards: [{ name: 'Token' }], factions: [{ name: 'Guards of Qeynos', up: true }] }),
  quest('Become PvP (Qeynos)', { startZone: 'Qeynos Catacombs', factions: [{ name: 'Priests of Life', up: false }], requiredItems: ['Token'] }),
  quest('Heretic Toy', { requiredItems: ['Token'] }),
  quest('Next Quest', { requiredItems: ['Token'] }),
  quest('Badge Quests', { requiredItems: ['Token'] }),
  quest('Kunark Gone', { eraTag: 'Kunark' })
]

const DETAILS: QuestDetailIndex = {
  'Become PvP (Qeynos)': { wikiDeleted: 'No longer in game' },
  'Heretic Toy': { wikiDeleted: 'Duplicate page and wrong spelling' },
  // a bare {{Delete}}: no reason given, so it stays listed with the mark
  'Badge Quests': { wikiDeleted: QUEST_WIKI_DELETED_DEFAULT },
  'Kunark Gone': { wikiDeleted: 'No longer in game' }
}

const OUT = (q: QuestEntry): boolean => q.eraTag === 'Kunark'
const ctx = { details: DETAILS, pins: [] as string[], myClasses: [] as never[], outOfEra: OUT, now: new Date(2026, 11, 2) }
const f = (over: Partial<QuestFilters>): QuestFilters => ({ ...EMPTY_QUEST_FILTERS, ...over })
const pages = (r: ReturnType<typeof browseQuests>): string[] => r.rows.map((x) => x.quest.page).sort()

test('the mark: always "The wiki has this page marked for deletion", led by "No longer in game" when the reason says so; the reason is the hover', () => {
  const label = (wikiDeleted: string): string | undefined => questWikiDeletedLabel({ wikiDeleted })
  assert.equal(label('No longer in game'), GONE)
  assert.equal(label('not present in game'), GONE)
  assert.equal(label('Not in game anymore'), GONE)
  assert.equal(label('Removed in the revamp'), GONE)
  assert.equal(label('Duplicate page and wrong spelling'), MARK)
  assert.equal(label('quest was revamped, and this one is no longer valid a new page has been made for the updated quest'), MARK)
  assert.equal(label(QUEST_WIKI_DELETED_DEFAULT), MARK)
  assert.equal(questWikiDeletedLabel({}), undefined)
  assert.equal(questWikiDeletedLabel(undefined), undefined)
  assert.equal(questWikiDeletedReason(DETAILS['Heretic Toy']), 'Duplicate page and wrong spelling')
  assert.equal(questWikiDeletedReason(undefined), undefined)
})

test('a tag with a reason is hidden by default; a bare tag is marked but not hidden', () => {
  assert.deepEqual(
    [DETAILS['Heretic Toy'], DETAILS['Badge Quests'], {}, undefined].map((d) => [questIsWikiDeleted(d), questWikiDeletedHasReason(d), questHiddenByDefault(d)]),
    [
      [true, true, true],
      [true, false, false],
      [false, false, false],
      [false, false, false]
    ]
  )
})

test('by default the list, its count and a search leave reasoned tags out, keep a bare tag, and say how many hid', () => {
  const r = browseQuests(QUESTS, EMPTY_QUEST_FILTERS, ctx)
  assert.deepEqual(pages(r), ['Badge Quests', 'Live Quest', 'Next Quest'])
  assert.equal(r.scope, 3)
  assert.equal(r.notInGame, 2)
  const searched = browseQuests(QUESTS, f({ query: 'pvp' }), ctx)
  assert.deepEqual(pages(searched), [])
  assert.equal(searched.notInGame, 1, 'the search hit is hidden, and counted for the chip')
  assert.equal(browseQuests(QUESTS, f({ query: 'gone' }), ctx).later, undefined, 'an out-of-era hidden page is not "arriving later"')
  assert.equal(browseQuests(QUESTS, f({ query: 'badge' }), ctx).notInGame, undefined, 'a bare tag is no hidden row')
})

test('"Show not in game" lists them, counts them, and the era rule still holds', () => {
  const r = browseQuests(QUESTS, f({ showWikiDeleted: true }), ctx)
  assert.deepEqual(pages(r), ['Badge Quests', 'Become PvP (Qeynos)', 'Heretic Toy', 'Live Quest', 'Next Quest'])
  assert.equal(r.scope, 5)
  assert.equal(r.notInGame, undefined)
})

test('a pinned hidden-by-default page stays listed: the player chose it', () => {
  const r = browseQuests(QUESTS, EMPTY_QUEST_FILTERS, { ...ctx, pins: ['Heretic Toy'] })
  assert.deepEqual(pages(r), ['Badge Quests', 'Heretic Toy', 'Live Quest', 'Next Quest'])
  assert.equal(r.rows[0].quest.page, 'Heretic Toy')
})

test('facets count reasoned tags only with the toggle; without the details they cannot tell', () => {
  const zones = (show: boolean): string[] => questFacets(QUESTS, OUT, { details: DETAILS, showWikiDeleted: show }).zones.map((z) => `${z.value} ${String(z.count)}`)
  assert.deepEqual(zones(false), ['Qeynos Hills 3'])
  assert.deepEqual(zones(true), ['Qeynos Catacombs 1', 'Qeynos Hills 4'])
  assert.deepEqual(questFacets(QUESTS, OUT, { details: DETAILS }).factions.map((x) => x.value), ['Guards of Qeynos'])
  assert.equal(questFacets(QUESTS, OUT).zones.length, 2, 'no details: every in-era quest, as before')
})

test('the toggle is stored, defaults off, and widens rather than narrows (a remembered view choice: Clear filters leaves it alone)', () => {
  assert.equal(EMPTY_QUEST_FILTERS.showWikiDeleted, false)
  assert.equal(sanitizeQuestFilters({}).showWikiDeleted, false)
  assert.equal(sanitizeQuestFilters({ showWikiDeleted: 'yes' }).showWikiDeleted, false)
  assert.equal(sanitizeQuestFilters({ showWikiDeleted: true }).showWikiDeleted, true)
  assert.equal(questFiltersActive(f({ showWikiDeleted: true })), false)
})

test('"Used by" never offers a reasoned tag as the next quest; a bare tag is still offered', () => {
  const items: QuestItemIndex = { Token: { sources: [], usedBy: ['Become PvP (Qeynos)', 'Heretic Toy', 'Badge Quests', 'Next Quest'] } }
  assert.deepEqual(questUsedBy(QUESTS[0], items, QUESTS, DETAILS), ['Badge Quests', 'Next Quest'])
  assert.deepEqual(questUsedBy(QUESTS[0], {}, QUESTS, DETAILS), ['Next Quest', 'Badge Quests'], 'the catalog fallback too')
  assert.deepEqual(questUsedBy(QUESTS[0], items, QUESTS), ['Become PvP (Qeynos)', 'Heretic Toy', 'Badge Quests', 'Next Quest'], 'no details: as before')
})

test('the mark wherever a tagged page shows: hidden by default or not, with the reason (or its absence) as the hover', () => {
  assert.deepEqual(questGoneMark(DETAILS['Heretic Toy']), { label: MARK, hover: "The wiki's reason: Duplicate page and wrong spelling" })
  assert.deepEqual(questGoneMark(DETAILS['Become PvP (Qeynos)']), { label: GONE, hover: "The wiki's reason: No longer in game" })
  assert.deepEqual(questGoneMark(DETAILS['Badge Quests']), { label: MARK, hover: 'The wiki gives no reason' })
  assert.equal(questGoneMark(undefined), undefined)
  const r = browseQuests(QUESTS, EMPTY_QUEST_FILTERS, ctx)
  assert.equal(r.rows.find((x) => x.quest.page === 'Badge Quests')?.gone?.label, MARK, 'a bare tag: listed and marked')
  assert.equal(r.rows.find((x) => x.quest.page === 'Live Quest')?.gone, undefined)
})
