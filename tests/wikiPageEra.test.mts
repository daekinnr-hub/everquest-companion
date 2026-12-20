// The era banner a page the Gaps tab writes carries, and what it stands on (owner, 2026-12-10, War-Hardened
// Legplates: "this is kunark era why did you give me classic"; shared/wikiPageEra.ts): a zone first, else the
// first sighting against the Kunark launch (a guess when after it), never a silent Classic; the player's pick
// (gapEdits.ts `era`) written by Copy and Publish.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { wikiPageText } from '../src/shared/wikiPage'
import { wikiPageEra } from '../src/shared/gapPageEra'
import { bannerEraOf, eraGuessed, eraPickWords, pickPageEra, withEraBanner } from '../src/shared/wikiPageEra'
import { questDraftPage } from '../src/shared/gapQuestPage'
import { applyEditText, handEdited, readEdit, resetEdit, tidyEdit, withGapEdits } from '../src/shared/gapEdits'
import { editKey, type GapRow } from '../src/shared/gaps'
import { extraItemRows } from '../src/shared/gapExtraItems'
import type { QuestLog } from '../src/shared/gapQuests'
import type { LootEvent } from '../src/shared/types'

/** After the launch on any PC's clock (the launch is 2026-12-08 14:00 UTC), and well before it. */
const AFTER = '2026-12-09 20:15:00'
const BEFORE = '2026-11-20 10:00:00'

const tally = (names: readonly string[]): { entries: { name: string; n: number }[]; distinct: number } => ({ entries: names.map((name) => ({ name, n: 1 })), distinct: names.length })

/** War-Hardened Legplates as the owner's Gaps tab had it: an item no zone placed, first seen after the launch. */
const legplates = (first = AFTER): GapRow => ({ domain: 'item', name: 'War-Hardened Legplates', kinds: ['captured'], count: 1, first, last: first, details: { samples: [] } }) as GapRow

const looted = (zone: string, first: string): { row: GapRow; loot: LootEvent[] } => ({
  row: { domain: 'item', name: 'Test Shard', kinds: ['looted'], count: 1, first, last: first, details: { samples: [], zones: tally([zone]) } } as GapRow,
  loot: [{ ts: 1, item: 'Test Shard', source: 'a test mob', zone }]
})

const mob = (zones: readonly string[], first: string): GapRow =>
  ({ domain: 'mob', name: 'a test sarnak', kinds: ['considered'], count: 1, first, last: first, details: { samples: [], zones: tally(zones) } }) as unknown as GapRow

test('Legplates: an item with no zone, first seen after the Kunark launch, is written Kunark, marked a guess', () => {
  const row = legplates()
  assert.match(wikiPageText(row, [], {}), /^\{\{Kunark Era\}\}\n<onlyinclude>\{\{Itempage/)
  const pick = wikiPageEra(row, [], {})
  assert.deepEqual(pick, { era: 'kunark', basis: 'after', seen: AFTER })
  assert.ok(pick !== undefined && eraGuessed(pick))
  const words = eraPickWords(pick)
  assert.equal(words.caption, 'a guess: first seen 2026-12-09')
  assert.equal(words.warn, true)
  assert.match(words.tip, /^Copy and Publish write \{\{Kunark Era\}\}, a guess: no zone it was seen in states an era, and it was first seen 2026-12-09 20:15, after the Kunark launch/)
})

test('a zone proves the era as before, whatever the date: Kunark zone Kunark, classic zone Classic', () => {
  const kunark = looted('Chardok', BEFORE)
  assert.match(wikiPageText(kunark.row, kunark.loot, {}), /^\{\{Kunark Era\}\}\n/)
  assert.deepEqual(wikiPageEra(kunark.row, kunark.loot, {}), { era: 'kunark', basis: 'zone', zone: 'Chardok' })
  const classic = looted('Lower Guk', AFTER)
  assert.match(wikiPageText(classic.row, classic.loot, {}), /^\{\{Classic Era\}\}\n/)
  const pick = wikiPageEra(classic.row, classic.loot, {})
  assert.deepEqual(pick, { era: 'classic', basis: 'zone', zone: 'Lower Guk' })
  assert.ok(pick !== undefined && !eraGuessed(pick))
  assert.deepEqual(eraPickWords(pick), {
    caption: 'seen in Lower Guk',
    tip: 'Copy and Publish write {{Classic Era}}: it was seen in Lower Guk, a Classic zone. Click the other era to change it.',
    warn: false
  })
  // A Kunark zone anywhere in the list wins; a zone that states no era (a hub, an unknown string) proves nothing.
  assert.deepEqual(pickPageEra(['Lower Guk', 'Chardok'], BEFORE), { era: 'kunark', basis: 'zone', zone: 'Chardok' })
  assert.deepEqual(pickPageEra(['The Bazaar', 'Nowhere Known'], AFTER), { era: 'kunark', basis: 'after', seen: AFTER })
})

test('no zone: seen before the launch is Classic on evidence; no date at all is Classic, asking for a pick', () => {
  const before = wikiPageEra(legplates(BEFORE), [], {})
  assert.deepEqual(before, { era: 'classic', basis: 'before', seen: BEFORE })
  assert.ok(before !== undefined && !eraGuessed(before))
  assert.equal(eraPickWords(before).caption, 'seen 2026-11-20, before Kunark')
  const none = wikiPageEra(legplates(''), [], {})
  assert.deepEqual(none, { era: 'classic', basis: 'none' })
  assert.ok(none !== undefined && eraGuessed(none))
  assert.deepEqual(eraPickWords(none).caption, 'no zone or date: pick one')
  assert.match(wikiPageText(legplates(''), [], {}), /^\{\{Classic Era\}\}\n/)
})

test('the same rule on every page Copy builds: mob, merchant, spell and quest draft', () => {
  assert.match(wikiPageText(mob([], AFTER), [], {}), /^\{\{Kunark Era\}\}\n\{\{Namedmobpage/)
  assert.deepEqual(wikiPageEra(mob([], AFTER), [], {}), { era: 'kunark', basis: 'after', seen: AFTER })
  assert.deepEqual(wikiPageEra(mob(['The Overthere'], BEFORE), [], {}), { era: 'kunark', basis: 'zone', zone: 'The Overthere' })
  assert.deepEqual(wikiPageEra(mob(['Lower Guk'], AFTER), [], {}), { era: 'classic', basis: 'zone', zone: 'Lower Guk' })
  const merchant = { ...mob([], AFTER), role: 'Merchant' } as GapRow
  assert.match(wikiPageText(merchant, [], {}), /^\{\{Kunark Era\}\}\n\{\{MerchantPage/)
  const spell = { domain: 'spell', name: 'Test Spell of Kunark', kinds: ['cast'], count: 1, first: AFTER, last: AFTER, details: { samples: [] } } as unknown as GapRow
  assert.match(wikiPageText(spell, [], {}), /^\{\{Kunark Era\}\}\n/)
  assert.deepEqual(wikiPageEra(spell, [], {}), { era: 'kunark', basis: 'after', seen: AFTER })
  const steps = (zone?: string): QuestLog => ({ giver: 'A Tester', zone: zone ?? null, npcs: ['A Tester'], steps: [{ at: AFTER, kind: 'assigned', npc: 'A Tester' }], reruns: 0 })
  assert.ok(questDraftPage('A Test Quest', steps()).startsWith('{{Kunark Era}}\n'), 'no home zone, first step after the launch')
  assert.ok(questDraftPage('A Test Quest', steps('Lower Guk')).startsWith('{{Classic Era}}\n'), 'a classic home zone, as before')
  const quest = { domain: 'quest', name: 'A Test Quest', kinds: ['assigned'], count: 1, first: AFTER, last: AFTER, details: { samples: [] }, quest: steps() } as unknown as GapRow
  assert.deepEqual(wikiPageEra(quest, [], {}), { era: 'kunark', basis: 'after', seen: AFTER })
})

test('a Copy that writes no whole page has no era to pick; a captured window of a page the wiki has is not dated by its capture', () => {
  const redirect = { ...legplates(), suggest: { name: 'War Hardened Legplates', page: 'War Hardened Legplates', distance: 1 } } as GapRow
  assert.equal(wikiPageEra(redirect, [], {}), undefined)
  const update = { ...legplates(), windowUpdate: { page: 'War-Hardened Legplates', diffs: [], wikiStats: '', gameStats: '' } } as GapRow
  assert.deepEqual(wikiPageEra(update, [], {}), { era: 'classic', basis: 'none' })
})

test('the owner pick is stored per row, kept by Reset, and written by Copy and Publish, never over a live page', () => {
  const row = legplates()
  const [picked] = withGapEdits([row], { [editKey(row)]: { era: 'classic' } })
  assert.deepEqual(picked.edit, { era: 'classic' })
  assert.equal(handEdited(picked.edit), false, 'a picked era is no hand correction of what the log says')
  assert.deepEqual(resetEdit({ name: 'X', era: 'kunark' }), { era: 'kunark' }, 'Reset keeps the pick, which has its own control')
  assert.deepEqual(tidyEdit({ era: 'kunark' }), { era: 'kunark' })
  assert.equal(tidyEdit({ era: undefined }), null, 'dropping the pick leaves nothing')
  assert.equal(readEdit({ era: 'velious' }), undefined, 'a stored value no page carries is ignored')
  const text = applyEditText(wikiPageText(picked, [], {}), picked)
  assert.match(text, /^\{\{Classic Era\}\}\n<onlyinclude>\{\{Itempage/, 'Copy writes the pick over the guess')
  assert.equal(applyEditText('{{Kunark Era}}\nmerged live page\n', picked, true), '{{Kunark Era}}\nmerged live page\n', "a merged live page keeps its own banner")
  assert.equal(applyEditText('#REDIRECT [[X]]\n', picked), '#REDIRECT [[X]]\n', 'text with no banner is left alone')
  const words = eraPickWords(wikiPageEra(picked, [], {}) ?? { era: 'kunark', basis: 'none' }, 'classic')
  assert.equal(words.caption, 'your pick')
  assert.equal(words.warn, false)
  assert.match(words.tip, /^Your pick: Copy and Publish write \{\{Classic Era\}\}\. Without it the app writes \{\{Kunark Era\}\}, a guess: no zone/)
  assert.equal(withEraBanner('{{Classic Era}}\nx', 'kunark'), '{{Kunark Era}}\nx')
  assert.equal(bannerEraOf('{{Classic Era}} extra\n'), undefined, 'only a banner line of its own')
})

test("a held item's First is the first inventory export that listed it, so an item held before the launch dates Classic", () => {
  const [row] = extraItemRows(
    [{ name: 'Old Shield', kind: 'held', at: '2026-12-09T12:00:00.000Z', first: '2026-11-01T12:00:00.000Z', count: 1, samples: [] }],
    []
  )
  assert.ok(row.first > '2026-10-31' && row.first < '2026-11-03', `the first export, not the newest: ${row.first}`)
  assert.equal(wikiPageEra(row, [], {})?.basis, 'before')
})
