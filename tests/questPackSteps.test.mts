// The quest pack's step reader (scripts/sources/questChecklist.ts, questSteps.ts, questStepLine.ts, questSectionSteps.ts,
// questPartEra.ts)
// on shapes taken from the committed quest cache (scripts/sources/cache/quests). Wiki text, not game log.

import { test } from 'node:test'
import type { TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { checklistLines } from '../scripts/sources/questChecklist'
import { buildQuestNames } from '../scripts/sources/questNames'
import { questWikitext, readQuestPackInputs } from '../scripts/sources/questPackInputs'
import { stepsFromChecklist } from '../scripts/sources/questSteps'
import { buildQuestDetail } from '../scripts/sources/questDetail'
import { withSectionWalkthroughs } from '../scripts/sources/questSectionSteps'
import { eraParts, withPartEras } from '../scripts/sources/questPartEra'
import type { QuestDetail, QuestStep } from '../src/shared/quests/types'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const inputs = readQuestPackInputs(ROOT)

/**
 * The revision of each cached page these tests were written against. A wiki refresh that brings a
 * newer one skips the test instead of failing it: the page's lines may have been reworded. The
 * rules themselves are pinned by the inline samples in this file and in questPackTurnIns.test.mts.
 */
const WRITTEN_AT: Record<string, number> = { "Zimel's Blades (SoulFire)": 174609, 'The Fiery Avenger': 181206, 'Warrior Epic Quest': 162930 }

/** The steps of a cached quest page's checklist, or undefined (and the test skipped) when the page has changed. */
function cachedSteps(t: TestContext, title: string): QuestStep[] | undefined {
  const member = inputs.members.find((m) => m.title === title)
  if (member === undefined || inputs.revs[String(member.pageid)] !== WRITTEN_AT[title]) {
    t.skip(`${title} is not cached at the revision this test was written against`)
    return undefined
  }
  const quest = inputs.quests.find((q) => q.page === title)
  const npcs = [quest?.giver, ...(quest?.relatedNpcs ?? [])].filter((n): n is string => n !== undefined)
  return stepsFromChecklist(checklistLines(questWikitext(ROOT, member.pageid) ?? ''), { names: inputs.names, npcs }).steps
}

const NAMES = buildQuestNames({
  itemTitles: ['token of generosity', 'token of bravery', 'cloth shirt', 'scroll in a bottle', 'coldain hero\'s insignia ring', 'jade reaver', 'enchanted clay', 'torch of the elements', 'a sparkling sapphire', 'tiny key', 'pawn\'s khukri', 'a wooden heart', 'tattered toupee', 'crate of tonic'],
  items: {},
  mobs: [
    { page: 'Altunic Jartin', name: 'Altunic Jartin' },
    { page: 'Merko Quetalis', name: 'Merko Quetalis' },
    { page: 'Guard Willia', name: 'Guard Willia' },
    { page: 'Kinlo Strongarm', name: 'Kinlo Strongarm', zones: ['North Kaladim'] },
    { page: "Neh'Ashiir", name: "Neh'Ashiir", zones: ['City of Mist'] },
    { page: 'Toxdil', name: 'Toxdil' },
    { page: 'Arch Duke Xog', name: 'Arch Duke Xog' },
    { page: 'Seneschal Aldikar', name: 'Seneschal Aldikar' },
    { page: 'Sanfyrd Featherhead', name: 'Sanfyrd Featherhead' },
    { page: 'A treant', name: 'a treant' }
  ],
  redirects: [],
  questPages: []
})

function steps(checklist: string, npcs: string[] = []): QuestStep[] {
  return stepsFromChecklist(checklistLines(`{{CheckboxList}}\n${checklist}\n{{End}}\n`), { names: NAMES, npcs }).steps
}

const items = (list: { item: string; count?: number }[] | undefined): string[] =>
  (list ?? []).map((n) => (n.count === undefined ? n.item : `${String(n.count)}x ${n.item}`))

test("Zimel's Blades (SoulFire): the checklist's six parts, in page order", (t) => {
  const all = cachedSteps(t, "Zimel's Blades (SoulFire)")
  if (!all) return
  const parts = [...new Set(all.map((s) => s.part))]
  assert.deepEqual(parts, ['A Sealed Note', 'The Testimony', 'The Hilt', 'The Sword of Faith', 'Note', 'Final Turn-ins'])
})

test("Zimel's Blades (SoulFire): the chain from the champagne to the sealed note", (t) => {
  const all = cachedSteps(t, "Zimel's Blades (SoulFire)")
  if (!all) return
  const give = (npc: string, item: string): QuestStep | undefined =>
    all.find((s) => s.kind === 'give' && s.npc === npc && (s.gives ?? []).some((g) => g.item === item))

  const tykar = give('Tykar Renlin', "Drom's Champagne")
  assert.deepEqual(items(tykar?.gives), ["4x Drom's Champagne"])
  assert.deepEqual(tykar?.receives, ['Bunker Cell #1'])
  assert.equal(tykar?.zone, 'East Freeport')

  // "Turn in Juice, Goo, and Bunker Cell #1": the short names are the part's own items.
  const prisoner = give('a prisoner', 'Bunker Cell #1')
  assert.deepEqual(items(prisoner?.gives), ['Bog Juice', 'Edible Goo', 'Bunker Cell #1'])
  assert.deepEqual(prisoner?.receives, ['H. K. 102'])

  const kiolna = give('Assistant Kiolna', 'H. K. 102')
  assert.deepEqual(kiolna?.receives, ['A Sealed Note'])
  // The sealed note is handed over in another part, written without its link.
  assert.deepEqual(give('Brother Hayle', 'A Sealed Note')?.receives, ['Note'])
})

test("Zimel's Blades (SoulFire): kills, both tokens, the gates, the final hand-in", (t) => {
  const all = cachedSteps(t, "Zimel's Blades (SoulFire)")
  if (!all) return
  const xicotl = all.find((s) => s.npc === 'Xicotl')
  assert.equal(xicotl?.kind, 'kill')
  assert.deepEqual(xicotl?.receives, ['Glowing Sword Hilt'])
  assert.equal(xicotl?.zone, 'Mistmoore Castle')

  // "Turn in both Tokens to Merko to spawn Guard Willia": two items, a short NPC name, and a spawn is no item.
  const tokens = all.find((s) => s.text.startsWith('Turn in both Tokens'))
  assert.equal(tokens?.npc, 'Merko Quetalis')
  assert.deepEqual(items(tokens?.gives), ['Token of Generosity', 'Token of Bravery'])
  assert.equal(tokens?.receives, undefined)

  const altunic = all.find((s) => s.npc === 'Altunic Jartin')
  assert.deepEqual(altunic?.gate, { standing: 'Amiable', text: 'requires Amiable' })
  const truth = all.find((s) => s.kind === 'faction' && s.gate?.faction === 'Knights of Truth')
  assert.equal(truth?.gate?.standing, 'Warmly')
  assert.equal(all.find((s) => s.gate?.faction === 'Priests of Life')?.gate?.standing, 'Warmly')

  const last = all[all.length - 1]
  assert.equal(last.npc, 'Brother Hayle')
  assert.deepEqual(items(last.gives), ['Note', 'Testimony', 'Glowing Sword Hilt', 'Brilliant Sword of Faith'])
  assert.equal(new Set(all.map((s) => s.id)).size, all.length, 'step ids are unique')
  assert.deepEqual(all.map((s) => s.order), all.map((_s, i) => i))
})

test('a `Receive [[X]]` line is what the hand-in above it yields', () => {
  const s = steps("* Turn in your newbie note to [[Arch Duke Xog]]\n* Receive [[Pawn's Khukri]]")
  assert.equal(s.length, 1)
  assert.equal(s[0].kind, 'give')
  assert.deepEqual(s[0].receives, ["Pawn's Khukri"])
})

test('`Give [[NPC]] in <Zone> the <item>`: the NPC, where it stands, the item by its short name', () => {
  const s = steps('* Kill a black reaver, loot a [[Jade Reaver]].\n* Give [[Kinlo Strongarm]] in North Kaladim the Jade Reaver to receive [[Enchanted Clay]].')
  assert.equal(s[1].npc, 'Kinlo Strongarm')
  assert.equal(s[1].zone, 'North Kaladim')
  assert.deepEqual(items(s[1].gives), ['Jade Reaver'])
  assert.deepEqual(s[1].receives, ['Enchanted Clay'])
})

test('a number that labels an item is not a count; a stated count is', () => {
  const s = steps("* Give [[Seneschal Aldikar]] your ring 9 [[Coldain Hero's Insignia Ring]]\n* Give 4x [[Cloth Shirt]] to [[Altunic Jartin]]")
  assert.deepEqual(items(s[0].gives), ["Coldain Hero's Insignia Ring"])
  assert.deepEqual(items(s[1].gives), ['4x Cloth Shirt'])
})

test('the sentence after a kill that starts with Loot is its yield; a longer line stops at its first sentence', () => {
  const s = steps("* Kill [[Neh'Ashiir]] in the City of Mist. Loot the [[Torch of the Elements]].\n* Kill [[Guard Willia]]. He is level 30. Bring a [[Cloth Shirt]].")
  assert.deepEqual(s[0].receives, ['Torch of the Elements'])
  assert.equal(s[0].zone, 'City of Mist')
  assert.equal(s[1].npc, 'Guard Willia')
  assert.equal(s[1].receives, undefined)
})

test('what the NPC hands back is a yield, not part of the hand-in', () => {
  const s = steps('* Find [[Toxdil]] behind the hidden wall and give him [[A Sparkling Sapphire]], and he will give you a [[Tiny Key]]')
  assert.equal(s[0].npc, 'Toxdil')
  assert.deepEqual(items(s[0].gives), ['A Sparkling Sapphire'])
  assert.deepEqual(s[0].receives, ['Tiny Key'])
})

test('a short form that could be several things names nothing', () => {
  // "the 6 scrolls" beside one linked scroll is six different things; "the items" is no name at all.
  const s = steps('* Pick up [[Scroll in a Bottle]]\n* Give the 6 scrolls to [[Altunic Jartin]]\n* Give the items to [[Merko Quetalis]]')
  assert.equal(s[1].gives, undefined)
  assert.equal(s[1].npc, 'Altunic Jartin')
  assert.equal(s[2].gives, undefined)
})

test('a title with sub-lines is a part; its item is what the act under it yields', () => {
  const s = steps(
    [
      '* Obtain [[A Wooden Heart]]',
      '** Loot from either [[a treant]] (Karanas),',
      '* Obtain [[Tattered Toupee]]',
      '** Turn in [[Crate of Tonic]] to [[Sanfyrd Featherhead]] (to receive [[Tattered Toupee]])'
    ].join('\n')
  )
  assert.deepEqual(s.map((x) => [x.part ?? '', x.kind]), [
    ['Obtain A Wooden Heart', 'kill'],
    ['Obtain Tattered Toupee', 'give']
  ])
  assert.deepEqual(s[0].receives, ['A Wooden Heart'])
  // With nothing under it that could yield the item, the title stays a step so the item is not lost.
  const alone = steps(['* Obtain [[A Wooden Heart]]', '** Ask around the Karanas'].join('\n'))
  assert.deepEqual(alone.map((x) => [x.kind, items(x.needs)]), [['get', ['A Wooden Heart']], ['other', []]])
})

test('a block with no {{End}} runs to the next == section; `:*` is one level down; a heading inside names the part', () => {
  const wt = [
    '== Checklist =={{CheckboxList}}',
    '==== The Shirt ====',
    '* [[Cloth Shirt]] x2',
    ':* from [[Altunic Jartin]]',
    '== Walkthrough ==',
    '* [[Token of Bravery]] is not a checklist line'
  ].join('\n')
  const lines = checklistLines(wt)
  assert.deepEqual(lines.map((l) => [l.depth, l.heading]), [[1, 'The Shirt'], [2, 'The Shirt']])
  const s = stepsFromChecklist(lines, { names: NAMES, npcs: [] })
  assert.deepEqual(s.checklist, [[1, 'Cloth Shirt x2'], [2, 'from Altunic Jartin']])
})

test('a block whose lead-in says so lists things to hand in; a kill names who dies even when a zone shares the name', () => {
  const wt = 'Turn-ins to [[Altunic Jartin]] in North Freeport.{{CheckboxList}}\n*[[Token of Bravery]]\n:*3x [[Cloth Shirt]]\n{{End}}\n'
  const r = stepsFromChecklist(checklistLines(wt), { names: NAMES, npcs: [] })
  assert.deepEqual(r.turnIns, [{ item: 'Cloth Shirt', count: 3 }])
  const prose = stepsFromChecklist(checklistLines('{{CheckboxList}}\n* [[Cloth Shirt]]\n{{End}}\n'), { names: NAMES, npcs: [] })
  assert.deepEqual(prose.turnIns, [])
  const kill = steps("* Kill [[Neh'Ashiir]] and Loot The [[Torch of the Elements]]\n* Combine the [[Cloth Shirt]] with the [[Tiny Key]] to produce the [[Jade Reaver]]")
  assert.equal(kill[0].npc, "Neh'Ashiir")
  assert.deepEqual(items(kill[1].needs), ['Cloth Shirt', 'Tiny Key'])
  assert.deepEqual(kill[1].receives, ['Jade Reaver'])
})

test("a combine's result after `to craft`, `for [[X]]` or `into`, its container apart (Monk Shackle Quests' lines)", () => {
  const read = steps('* Combine in [[Tattered Toupee]] for [[Crate of Tonic]]\n* Combine all the fingers in [[Wooden Heart|the heart]] to craft the [[Jade Reaver]]\n* Combine the [[Cloth Shirt]] into a [[Scroll in a Bottle]]')
  assert.deepEqual(read.map((s) => [s.kind, s.container, s.receives]), [
    ['craft', 'Tattered Toupee', ['Crate of Tonic']],
    ['craft', 'Wooden Heart', ['Jade Reaver']],
    ['craft', undefined, ['Scroll in a Bottle']]
  ])
  assert.deepEqual(items(read[2].needs), ['Cloth Shirt'])
})

test('The Fiery Avenger: coin, two books by one plural, the blessings', (t) => {
  const all = cachedSteps(t, 'The Fiery Avenger')
  if (!all) return
  const books = all.find((s) => s.coin === '1000 platinum')
  assert.deepEqual(items(books?.gives), ['Torn, burnt book', 'Torn, Frost covered book'])
  assert.deepEqual(books?.receives, ['Book of Scale'])
  const final = all[all.length - 1]
  assert.equal(final.npc, 'Inte Akera')
  assert.deepEqual(items(final.gives), ["Miragul's Head", "Miragul's Robe", 'Blessing of Nobility', 'Blessing of Sacrifice'])
  assert.equal(final.gate?.faction, 'Deepwater Knights')
  // The bracketed advice names Kerra Isle; that is not where the hand-in is.
  assert.equal(final.zone, undefined)
})

test('Warrior Epic Quest: the combine takes both hilts and both blades in the scabbard', (t) => {
  const all = cachedSteps(t, 'Warrior Epic Quest')
  if (!all) return
  const combine = all.find((s) => s.kind === 'craft')
  assert.equal(combine?.container, 'Red Scabbard')
  assert.deepEqual(combine?.receives, ['Jagged Blade of War'])
  assert.deepEqual(items(combine?.needs), ['Jeweled Dragon Head Hilt', 'Finely Crafted Dragon Head Hilt', 'Ancient Sword Blade', 'Ancient Blade'])
  const rebreathers = all.find((s) => s.npc === 'Denken Strongpick')
  assert.ok(items(rebreathers?.gives).includes('2x Rebreather'))
})

test('a coin with a thousands comma is one number, its unit written apart or run on (The Etched Stone)', () => {
  const [kazzel, darfumpel, guard] = steps(
    ['*Give 2,000pp to [[Merko Quetalis]] to receive a [[Cloth Shirt]].', '*Give 1,000 platinum and [[Tiny Key]] to [[Toxdil]].', '*Give 2 gold and 10,000pp to [[Guard Willia]].'].join('\n')
  )
  assert.equal(kazzel.coin, '2000 platinum')
  assert.equal(darfumpel.coin, '1000 platinum')
  assert.deepEqual(items(darfumpel.gives), ['Tiny Key'])
  // the first coin of a hand-in stands; a comma between two numbers of their own is no thousands mark
  assert.equal(guard.coin, '2 gold')
})

test('a kill with its drops listed under it yields them; the list lines are no steps (Magician Epic Quest)', () => {
  const names = buildQuestNames({
    itemTitles: ['torn page of mastery earth', 'torn page of mastery fire', 'torn page of mastery wind', 'words of mastery', 'withered 3 inch finger'],
    items: {},
    mobs: [
      { page: 'A Magician', name: 'A Magician', zones: ['Najena'] },
      { page: 'A Goblin Magician', name: 'A Goblin Magician', zones: ['Najena'] },
      { page: 'Akksstaff', name: 'Akksstaff', zones: ['Najena'] },
      { page: 'Fingered skeleton', name: 'Fingered skeleton' }
    ],
    redirects: [],
    questPages: []
  })
  const run = (lines: string[]): QuestStep[] => stepsFromChecklist(checklistLines(`{{CheckboxList}}\n${lines.join('\n')}\n{{End}}\n`), { names, npcs: [] }).steps
  const s = run([
    '* Kill [[A Magician]] and [[A Goblin Magician]] in [[Najena]] until you have the:',
    '** [[Torn Page of Mastery Earth]]',
    '** [[Torn Page of Mastery Fire]]',
    '** [[Torn Page of Mastery Wind]].',
    '* Give the torn pages to [[Akksstaff]] in Najena. Receive the [[Words of Mastery]].'
  ])
  assert.deepEqual(s.map((x) => x.kind), ['kill', 'give'])
  assert.equal(s[0].npc, 'A Magician')
  assert.deepEqual(s[0].receives, ['Torn Page of Mastery Earth', 'Torn Page of Mastery Fire', 'Torn Page of Mastery Wind'])
  // the kill keeps the page's words, so its id (stored ticks) stands
  assert.equal(s[0].text, 'Kill A Magician and A Goblin Magician in Najena until you have the:')
  // `A [[X]]` under a kill that says it in words (Monk Shackle Quests' four fingers)
  const fingers = run(['* Kill [[Fingered skeleton]] to receive four fingers.', '** A [[Withered 3 Inch Finger]]'])
  assert.deepEqual(fingers.map((x) => [x.kind, x.receives]), [['kill', ['Withered 3 Inch Finger']]])
  // A line under the kill that is more than an item, or a count, keeps every line a step.
  const told = run(['* Kill [[A Magician]] until you have the:', '** [[Torn Page of Mastery Earth]] from [[Akksstaff]]', '** [[Torn Page of Mastery Fire]]'])
  assert.deepEqual(told.map((x) => x.kind), ['kill', 'get', 'get'])
  assert.equal(told[0].receives, undefined)
  const counted = run(['* Kill [[A Magician]] until you have:', '** 2x [[Torn Page of Mastery Earth]]'])
  assert.deepEqual(counted.map((x) => x.kind), ['kill', 'get'])
  // A kill that already names what it yields keeps its own yield and the lines under it.
  const named = run(['* Kill [[A Magician]] to loot [[Torn Page of Mastery Wind]]', '** [[Torn Page of Mastery Earth]]'])
  assert.deepEqual(named.map((x) => [x.kind, x.receives ?? []]), [['kill', ['Torn Page of Mastery Wind']], ['get', []]])
})

// ---- Monk Shackle Quests review fixes (2026-12-18, owner yes to A to E) ----------------------------------------------

const SHACKLE = 'Monk Shackle Quests'
const SHACKLE_REV = 209563
const RANGER = 'Ranger Epic Quest'
const RANGER_REV = 204284

/** A cached page's rule-read detail, or undefined (and the test skipped) when the cache holds another revision. */
function cachedDetail(t: TestContext, title: string, rev: number): QuestDetail | undefined {
  const member = inputs.members.find((m) => m.title === title)
  const quest = inputs.quests.find((q) => q.page === title)
  if (member === undefined || quest === undefined || inputs.revs[String(member.pageid)] !== rev) {
    t.skip(`${title} is not cached at revision ${String(rev)}`)
    return undefined
  }
  return buildQuestDetail(quest, questWikitext(ROOT, member.pageid) ?? '', { names: inputs.names, itemTitle: () => undefined, ingredientsOf: () => [] })
}

const SHACKLE_NAMES = buildQuestNames({
  itemTitles: ['iksar bandit mask', 'shackle of stone', 'tattered sack from rinmark', 'iksar left hand', 'iksar right hand', 'full sack for master', 'part of a large key', "forpar's note to himself", 'guild summons', 'shackle of dust'],
  items: {},
  mobs: [
    { page: 'Master Raska', name: 'Master Raska' },
    { page: 'An Iksar master', name: 'an Iksar master' },
    { page: 'A Sarnak courier', name: 'a Sarnak courier' },
    { page: 'Forpar Fizfla', name: 'Forpar Fizfla' },
    { page: 'Grand Master Glox', name: 'Grand Master Glox' }
  ],
  redirects: [],
  questPages: []
})

const shackleSteps = (page: string): QuestStep[] => stepsFromChecklist(checklistLines(page), { names: SHACKLE_NAMES, npcs: [] }).steps

test('A: a generic Checkbox or Checklist heading names its part by the == section it stands under', (t) => {
  const page = [
    '== Shackle Quest No. 2 (Stone) ==',
    '=== Checkbox ===',
    '{{CheckboxList}}',
    '* Obtain two [[Iksar Bandit Mask]]s',
    '* Turn in shackles and masks to [[Master Raska]] (to receive [[Shackle of Stone]])',
    '{{End}}',
    '== Shackle Quest No. 6 (Steel) ==',
    '===Checklist===',
    '{{CheckboxList}}',
    '* Talk to [[an Iksar master]] "Rinmark" (to receive [[Part of a Large Key]])',
    '{{End}}'
  ].join('\n')
  assert.deepEqual([...new Set(shackleSteps(page).map((s) => s.part))], ['Shackle Quest No. 2 (Stone)', 'Shackle Quest No. 6 (Steel)'])
  // a section that is itself generic names nothing (page 15590's `== Walkthrough ==` / `===Checklist===`), on a page of
  // several blocks too
  const generic = page.replace('== Shackle Quest No. 2 (Stone) ==', '== Walkthrough ==')
  assert.deepEqual(shackleSteps(generic).map((s) => s.part), [undefined, undefined, 'Shackle Quest No. 6 (Steel)'])
  // the cached page: no part is called "Checkbox"; the Stone, Bronze and Steel lines are in their sections
  const d = cachedDetail(t, SHACKLE, SHACKLE_REV)
  if (d === undefined) return
  const parts = new Set((d.steps ?? []).map((s) => s.part))
  assert.equal(parts.has('Checkbox'), false)
  for (const p of ['Shackle Quest No. 2 (Stone)', 'Shackle Quest No. 5 (Bronze)', 'Shackle Quest No. 6 (Steel)']) assert.ok(parts.has(p), p)
  assert.equal((d.steps ?? []).find((s) => s.text.startsWith('Turn in shackles and masks'))?.part, 'Shackle Quest No. 2 (Stone)')
  // the Rock section's own `*; Right Hand` titles still name its parts
  assert.equal((d.steps ?? []).find((s) => s.text.startsWith('Obtain Excavator Claws'))?.part, 'Right Hand')
})

test('B: a quest section with no checklist, on a page of checklisted sections, is read from its walkthrough', (t) => {
  const page = [
    '== Shackle Quest No. 0 (Dust)==',
    'Give the [[Guild Summons]] to [[Grand Master Glox]].',
    '== Shackle Quest No. 2 (Stone) ==',
    '{{CheckboxList}}',
    '* Turn in two [[Iksar Bandit Mask]]s to [[Master Raska]] (to receive [[Shackle of Stone]])',
    '{{End}}',
    '== Shackle Quest No. 6 (Steel) ==',
    '{{CheckboxList}}',
    '* Talk to [[an Iksar master]] "Rinmark" (to receive [[Part of a Large Key]])',
    '{{End}}',
    '== Related Quests ==',
    'Give the [[Guild Summons]] to [[Grand Master Glox]] again.'
  ].join('\n')
  const lines = checklistLines(page)
  const seeds = { names: SHACKLE_NAMES, npcs: [] }
  const s = withSectionWalkthroughs(stepsFromChecklist(lines, seeds).steps, lines, page, seeds)
  assert.deepEqual(s.map((x) => [x.part, x.kind, x.npc]), [
    ['Shackle Quest No. 0 (Dust)', 'give', 'Grand Master Glox'],
    ['Shackle Quest No. 2 (Stone)', 'give', 'Master Raska'],
    ['Shackle Quest No. 6 (Steel)', 'talk', 'an Iksar master']
  ])
  assert.deepEqual(s.map((x) => x.order), [0, 1, 2])
  assert.deepEqual(s[0].gives, [{ item: 'Guild Summons' }])
  // a page of one checklist reads no walkthrough
  const one = page.replace(/== Shackle Quest No\. 6 \(Steel\) ==[\s\S]*?\{\{End\}\}\n/, '')
  const oneLines = checklistLines(one)
  assert.equal(withSectionWalkthroughs(stepsFromChecklist(oneLines, seeds).steps, oneLines, one, seeds).length, 1)
  // nor one whose checklisted sections are about the page ("Highlights", "Checklist"): Ranger Epic Quest's "Making the
  // ..." sections retell its checklist
  const ranger = cachedDetail(t, RANGER, RANGER_REV)
  if (ranger !== undefined) assert.equal((ranger.steps ?? []).some((x) => x.part?.startsWith('Making ')), false)
  // the cached page: Dust's hand-in comes first, in the page's words (the summons has no item page)
  const d = cachedDetail(t, SHACKLE, SHACKLE_REV)
  if (d === undefined) return
  const first = (d.steps ?? [])[0]
  assert.deepEqual([first.part, first.kind, first.npc, first.text], ['Shackle Quest No. 0 (Dust)', 'give', 'Grand Master Glox', 'Give the summons to Grand Master Glox'])
})

test('C: a quoted name right after an NPC link, with no verb of saying, is a nickname and no words to say', (t) => {
  const [talk] = shackleSteps('{{CheckboxList}}\n* Talk to [[an Iksar master]] "Rinmark" to receive [[Tattered Sack from Rinmark]] (container)\n{{End}}')
  assert.deepEqual([talk.kind, talk.npc, talk.say, talk.receives], ['talk', 'an Iksar master', undefined, ['Tattered Sack from Rinmark']])
  // words to say stay: a say verb (the step reader's own sample, Forpar Fizfla), a say verb after the link, words that are no name
  const [say] = shackleSteps('{{CheckboxList}}\n* Say "What Components" to [[Forpar Fizfla]] in [[Steamfont Mountains]], Receive [[Forpar\'s Note to Himself]].\n{{End}}')
  assert.equal(say.say, 'What Components')
  const [ask] = shackleSteps('{{CheckboxList}}\n* Talk to [[an Iksar master]] and say "Rinmark" to receive [[Part of a Large Key]]\n{{End}}')
  assert.equal(ask.say, 'Rinmark')
  const [words] = shackleSteps('{{CheckboxList}}\n* Talk to [[an Iksar master]] "I am ready" to receive [[Part of a Large Key]]\n{{End}}')
  assert.equal(words.say, 'I am ready')
  const d = cachedDetail(t, SHACKLE, SHACKLE_REV)
  if (d === undefined) return
  const rinmark = (d.steps ?? []).filter((s) => s.kind === 'talk' && /"Rinmark"/.test(s.text))
  assert.equal(rinmark.length, 2)
  for (const s of rinmark) assert.equal(s.say, undefined, s.text)
})

test('E: "for another [[X]]" after a kill is the loot', (t) => {
  const [kill] = shackleSteps("{{CheckboxList}}\n* Kill [[a Sarnak courier]] for another [[Iksar Left Hand]] ('=|-')\n{{End}}")
  assert.deepEqual([kill.kind, kill.npc, kill.receives], ['kill', 'a Sarnak courier', ['Iksar Left Hand']])
  // `for a [[X]]` reads as before
  const [plain] = shackleSteps('{{CheckboxList}}\n* Kill [[a Sarnak courier]] for a [[Iksar Left Hand]]\n{{End}}')
  assert.deepEqual(plain.receives, ['Iksar Left Hand'])
  const d = cachedDetail(t, SHACKLE, SHACKLE_REV)
  if (d === undefined) return
  assert.deepEqual((d.steps ?? []).find((s) => s.text.startsWith('Kill a Sarnak courier'))?.receives, ['Iksar Left Hand'])
})

test("D: a part the page tags {{X Era Inline}} gives its steps that era, by heading or by words only it has", (t) => {
  const page = [
    '{{Kunark Era}}',
    '== Shackle Quest No. 5 (Bronze) ==',
    '* Give Filled Box to [[An Iksar Master]]',
    '== Shackle Quest No. 6 (Steel)==',
    '{{Velious Era Inline}}',
    '===Checklist===',
    '* Obtain a [[Nickel Key]] from [[a coerced penkeeper]] in Dalnir',
    '===Walkthrough===',
    'Bring the key.',
    '== Related Quests =='
  ].join('\n')
  const { parts } = eraParts(page)
  assert.deepEqual(parts.map((p) => [p.era, p.headings]), [['Velious', ['Shackle Quest No. 6 (Steel)', 'Checklist', 'Walkthrough']]])
  const step = (part: string | undefined, text: string): QuestStep => ({ id: text, order: 0, kind: 'other', text, ...(part === undefined ? {} : { part }) })
  const d = withPartEras({ steps: [step('Shackle Quest No. 5 (Bronze)', 'Give Filled Box to An Iksar Master'), step('Shackle Quest No. 6 (Steel)', 'Hail the slave'), step(undefined, 'Obtain a Nickel Key from a coerced penkeeper in Dalnir'), step(undefined, 'Give')] }, page)
  assert.deepEqual((d.steps ?? []).map((s) => s.era), [undefined, 'Velious', 'Velious', undefined])
  // no inline tag: the detail as it was
  const none = { steps: [step('X', 'Give')] }
  assert.equal(withPartEras(none, '{{Velious Era}}\n== X ==\nGive'), none)
  // the cached page: the Steel section's steps carry Velious, the rest none
  const member = inputs.members.find((m) => m.title === SHACKLE)
  const cached = cachedDetail(t, SHACKLE, SHACKLE_REV)
  if (cached === undefined || member === undefined) return
  const dated = withPartEras(cached, questWikitext(ROOT, member.pageid) ?? '').steps ?? []
  assert.deepEqual([...new Set(dated.filter((s) => s.era === 'Velious').map((s) => s.part))], ['Shackle Quest No. 6 (Steel)'])
  assert.equal(dated.filter((s) => s.era !== undefined && s.part !== 'Shackle Quest No. 6 (Steel)').length, 0)
})
