// A checklist's group labels drawn as headings, as the Magician epic writes them (src/shared/wikiText/
// wikiTextGroups.ts, through questGuideBlocks; owner, 2026-12-08: "the mage epic did a great job of formatting
// things for the 'read full wiki guide' but the other ones like monk sucks, conform to the formats of the mage
// one"). Over pages frozen from the cache on 2026-12-14, after that day's second delta (tests/fixtures/wiki/
// quests): the Monk epic (page-15741, rev 204227: bold group bullets, `:*` steps, an "OR perform the following
// sub-quest" line), the Magician epic (page-15194, rev 204826: already headings, must not change), the Wizard epic
// (page-15214: every step bold, no groups), The Lost Map (page-15676: bold steps with lines under them), and the
// checkbox-list pages the later tests name. Exact counts are pinned on those copies; every class's epic is read
// from the live cache and held to what a checklist must be (the wiki edits the epics' checklists most weeks: this
// file was re-pinned 4 times in the six days to 2026-12-14).

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { QUEST_GUIDE_OPTIONS, isQuestChecklistTitle, questGuideBlocks } from '../src/shared/quests/questGuide.ts'
import { checklistLines, checklistSections, questGuideCheckRows } from '../src/shared/quests/questGuideChecklist.ts'
import { wikiTextBlocks } from '../src/shared/wikiText/wikiTextBlocks.ts'
import { wikiTextSource } from '../src/shared/wikiText/wikiTextPrepass.ts'
import { runsText, wikiTextHinted, wikiTextSections } from '../src/shared/wikiText/wikiTextHints.ts'
import { labelOf, wikiTextGroupLabels } from '../src/shared/wikiText/wikiTextGroups.ts'
import { wikiTextInline } from '../src/shared/wikiText/wikiTextInline.ts'
import type { WikiBlock, WikiList } from '../src/shared/wikiText/wikiTextTypes.ts'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
/** A page frozen into tests/fixtures/wiki: exact pins hold on it. */
const page = (id: number): string => readFileSync(join(ROOT, `tests/fixtures/wiki/quests/page-${String(id)}.wikitext`), 'utf8')
/** The live cache, rewritten by every wiki delta: only properties are asserted on it. */
const live = (id: number): string => readFileSync(join(ROOT, `scripts/sources/cache/quests/page-${String(id)}.wikitext`), 'utf8')
const plain = (text: string): WikiBlock[] => wikiTextHinted(wikiTextBlocks(text, QUEST_GUIDE_OPTIONS))

/** The checklist section(s) as lines: "H4 name", "note: words", "- step" (two spaces a level deeper). */
function outline(blocks: readonly WikiBlock[]): string[] {
  const out: string[] = []
  const walk = (l: WikiList, d: number): void => {
    for (const it of l.items) {
      if (it.runs.length > 0) out.push(`${'  '.repeat(d)}${l.kind === 'dl' ? ':' : '-'} ${runsText(it.runs).slice(0, 40)}`)
      for (const s of it.sub) walk(s, d + 1)
    }
  }
  const sections = checklistSections(blocks)
  for (const s of wikiTextSections(blocks)) {
    if (!sections.has(s.title)) continue
    out.push(`== ${s.title}`)
    for (const b of s.blocks) {
      if (b.k === 'h') out.push(`H${String(b.level)} ${runsText(b.runs)}`)
      else if (b.k === 'p') out.push(`${b.hint?.kind === 'quote' ? 'note' : 'p'}: ${runsText(b.runs).slice(0, 40)}`)
      else if (b.k === 'list') walk(b.list, 0)
    }
  }
  return out
}
const heads = (lines: readonly string[]): string[] => lines.filter((l) => /^H\d /.test(l))

test('the Monk epic reads like the Magician epic: group headings, its steps one row each, the either/or a note above its group', () => {
  const lines = outline(questGuideBlocks(page(15741)))
  assert.deepEqual(heads(lines), [
    'H4 Robe of the Lost Circle sub-quest',
    'H4 Robe of the Whistling Fists sub-quest',
    'H4 First Book',
    'H4 Fist of Fire',
    'H4 Fist of Air',
    'H4 Fist of Earth',
    'H4 Fist of Water',
    'H4 Book Conversion (Dealing with Kaiaren)',
    'H4 Final Turn-in'
  ])
  // the section opens with the either/or, then the sub-quest's heading and its eight steps, flat
  assert.deepEqual(lines.slice(0, 5), [
    '== Short Walkthrough/Checklist',
    'note: Kill Brother Zephyl or Brother Qwinn and',
    'H4 Robe of the Lost Circle sub-quest',
    '- Obtain Purple Headband via quests.',
    '- Obtain Red Sash of Order via quests.'
  ])
  const firstGroup = lines.slice(3, lines.indexOf('H4 Robe of the Whistling Fists sub-quest'))
  assert.equal(firstGroup.length, 8)
  assert.ok(firstGroup.every((l) => l.startsWith('- ')), firstGroup.join('\n'))
  // the note keeps its words, not its bold
  const blocks = questGuideBlocks(page(15741))
  const note = blocks.find((b) => b.k === 'p' && b.hint?.kind === 'quote')
  assert.ok(note?.k === 'p')
  assert.equal(runsText(note.runs), 'Kill Brother Zephyl or Brother Qwinn and loot Robe of the Lost Circle OR perform the following sub-quest.')
  assert.ok(note.runs.every((r) => r.b !== true))
  // every step is a checklist row, the labels are not
  const rows = [...questGuideCheckRows(blocks)].map((it) => runsText(it.runs))
  assert.equal(rows.length, 26)
  assert.ok(!rows.some((r) => /sub-quest\s*$|^First Book$/.test(r)))
})

test('the Magician epic, already written with headings, is left exactly as it was (the same blocks)', () => {
  const before = plain(page(15194))
  const after = questGuideBlocks(page(15194))
  assert.deepEqual(after, before)
  assert.equal(wikiTextGroupLabels(before, isQuestChecklistTitle), before)
  assert.deepEqual(heads(outline(after)).slice(0, 4), ['H4 The Beginning (Optional)', "H4 Words of Magi'Kot", 'H4 Power of the Elements', 'H4 Words of Mastery'])
  assert.equal(checklistLines(after).length, 36)
})

test('bold steps are steps: the Wizard epic (every step bold) and The Lost Map (bold steps with lines under them) get no headings', () => {
  for (const id of [15214, 15676]) {
    const before = plain(page(id))
    const after = questGuideBlocks(page(id))
    assert.deepEqual(heads(outline(after)), heads(outline(before)), String(id))
  }
  // the Wizard epic's "Post-Revamp Checklist" is its checklist now (it was not before)
  assert.equal(checklistLines(questGuideBlocks(page(15214))).length, 29)
})

test('every class epic: its checklist section, the group headings and the rows it shows', () => {
  // On the live cache, what a checklist must be: a checklist section found, and the rows a walkthrough has (the
  // smallest, Paladin, had 13 on 2026-12-14). Exact titles, headings and rows on the two frozen copies: one read
  // through bold group labels (Monk), one written with headings (Magician). The live rows moved 4 times in 6 days
  // (Ranger 66 to 65; Bard 31 to 30; Necromancer 30 to 29; Warrior 30 to 35; Cleric, Druid earlier).
  const EPICS: [string, number][] = [
    ['Bard', 15165],
    ['Cleric', 15166],
    ['Druid', 15164],
    ['Enchanter', 15167],
    ['Magician', 15194],
    ['Monk', 15741],
    ['Necromancer', 15171],
    ['Paladin', 15195],
    ['Ranger', 15200],
    ['Rogue', 15202],
    ['Shadow Knight', 56658],
    ['Shaman', 15208],
    ['Warrior', 15168],
    ['Wizard', 15214]
  ]
  const shape = (text: string): [string, number, number] => {
    const blocks = questGuideBlocks(text)
    const lines = outline(blocks)
    const titles = lines.filter((l) => l.startsWith('== ')).map((l) => l.slice(3))
    return [titles.join('/'), heads(lines).length, checklistLines(blocks).length]
  }
  for (const [cls, id] of EPICS) {
    const [titles, , rows] = shape(live(id))
    assert.notEqual(titles, '', `${cls} (page ${String(id)}): no checklist section found`)
    assert.ok(rows >= 10, `${cls} (page ${String(id)}): only ${String(rows)} checklist rows`)
  }
  assert.deepEqual(shape(page(15741)), ['Short Walkthrough/Checklist', 9, 26], 'Monk, frozen')
  assert.deepEqual(shape(page(15194)), ['Checklist', 10, 36], 'Magician, frozen')
})

test('the three label shapes, a bracketed aside as a note, and what is never a label', () => {
  const g = (text: string): string[] => outline(questGuideBlocks(`== Checklist ==\n${text}`)).slice(1)
  // a bold bullet with lines under it (`:*` or `**`)
  assert.deepEqual(g("* '''First Book'''\n:* Get the book\n:* Hand it in"), ['H4 First Book', '- Get the book', '- Hand it in'])
  assert.deepEqual(g("* '''The Hilt:'''\n** Get the hilt\n*** from the chest"), ['H4 The Hilt', '- Get the hilt', '  - from the chest'])
  // a bold leaf followed by plain bullets
  assert.deepEqual(g("* '''Antonica'''\n* Beza from Everfrost\n* Caza from Lake Rathetear"), ['H4 Antonica', '- Beza from Everfrost', '- Caza from Lake Rathetear'])
  // a bold paragraph line over a list
  assert.deepEqual(g("'''Orb of Frozen Water'''\n* Loot the crown"), ['H4 Orb of Frozen Water', '- Loot the crown'])
  // the bold words with a bracketed aside after them: the aside is a note under the heading
  assert.deepEqual(g("* '''Acquire a Bowl''' ( '''Warning : be ready''' )\n:* Speak with Telin"), ['H4 Acquire a Bowl', 'note: ( Warning : be ready )', '- Speak with Telin'])
  // not labels: a bold sentence with lines under it, a bold warning, bold words then more words
  assert.deepEqual(g("* '''Buy the potion from Dargon.'''\n** Take it to Camin"), ['- Buy the potion from Dargon.', '  - Take it to Camin'])
  assert.deepEqual(g("* '''MUST BE THE LIVING VERSION'''\n** Kill it"), ['- MUST BE THE LIVING VERSION', '  - Kill it'])
  assert.deepEqual(g("* '''Obtain''' the [[Pouch]]\n** Kill it"), ['- Obtain the Pouch', '  - Kill it'])
  // outside a checklist nothing changes
  const walk = plain("== Walkthrough ==\n* '''First Book'''\n:* Get the book")
  assert.equal(wikiTextGroupLabels(walk, isQuestChecklistTitle), walk)
  assert.equal(labelOf(wikiTextInline("'''Obtain [[Stanos' Pouch]]'''"))?.head.map((r) => r.s).join(''), "Obtain Stanos' Pouch")
})

test('the checklist is found by its name: "Checklist", and the names pages give it beside that', () => {
  for (const t of ['Checklist', 'Checklists', 'Short Walkthrough/Checklist', 'High-level Checklist', 'Post-Revamp Checklist', 'Full Checklist']) assert.ok(isQuestChecklistTitle(t), t)
  for (const t of ['Walkthrough', 'Rewards', 'Long Walkthrough with dialogue', 'Checklisted']) assert.ok(!isQuestChecklistTitle(t), t)
})

test("the page's own checkbox list is the checklist, whatever its section is called: the Ranger epic (Highlights, the Making sections) and a Summary page", () => {
  const ranger = questGuideBlocks(page(15200))
  // the two checkbox lists: under "Highlights", and from the empty "Checklist" heading through the Making sections
  assert.deepEqual([...checklistSections(ranger)], ['Highlights', 'Making the Hardened Mixture', 'Making the Runecrested Bowl', 'Making Swiftwind', 'Making Refined Mithril Blade', 'Making Earthcaller'])
  const lines = outline(ranger)
  assert.deepEqual(heads(lines), ['H4 Acquiring the Shiny Tin Bowl', 'H4 Shiny Tin Bowl + 4x Foraged Items = Hardened Mixture', 'H4 Ancient Pattern + Platinum Speckled Powder + Enchanted Clay = Runecrested Bowl', 'H4 Refined Mithril Blade + Shattered Emerald of Corruption = Earthcaller'])
  // a lead-in ending in ":" is no row; its lines are
  const rows = [...questGuideCheckRows(ranger)].map((it) => runsText(it.runs))
  assert.ok(!rows.includes('Forage:'))
  assert.ok(rows.includes('Rose of Firiona from Firiona Vie'))
  // the walkthrough after the list's {{End}} is not the checklist
  assert.ok(!checklistSections(ranger).has('Short Walkthrough'))
  // a "= Summary =" page (The Tragic Tale of House Everling, page-72694)
  const summary = questGuideBlocks(page(72694))
  assert.deepEqual([...checklistSections(summary)], ['Summary'])
  assert.equal(questGuideCheckRows(summary).size, 7)
})

test("the checkbox marks: kept through the first pass (and a second), never drawn, an unclosed list ends with its section", () => {
  const src = wikiTextSource('== Highlights ==\n{{CheckboxList}}\n* one\n{{End}}\n\n* after', QUEST_GUIDE_OPTIONS)
  assert.equal(wikiTextSource(src, QUEST_GUIDE_OPTIONS), src)
  const b = plain(src)
  assert.deepEqual(b.map((x) => (x.k === 'list' ? `${runsText(x.list.items[0]?.runs ?? [])}${x.check === true ? ' [check]' : ''}` : x.k)), ['h', 'one [check]', 'after'])
  // unclosed: to the next heading of its level or higher, not past it
  const open = plain('== A ==\n{{CheckboxList}}\n* one\n=== A.1 ===\n* two\n== B ==\n* three')
  assert.deepEqual(open.filter((x) => x.k === 'list').map((x) => x.k === 'list' && x.check === true), [true, true, false])
  // no mark character reaches a run on any cached quest page
  const files = readdirSync(join(ROOT, 'scripts/sources/cache/quests')).filter((f) => f.endsWith('.wikitext'))
  const leak = (runs: readonly { s: string }[]): boolean => runs.some((r) => /[]/.test(r.s))
  for (const f of files) {
    const blocks = questGuideBlocks(readFileSync(join(ROOT, 'scripts/sources/cache/quests', f), 'utf8'))
    const bad = blocks.some((x) => (x.k === 'p' || x.k === 'h' ? leak(x.runs) : x.k === 'table' ? x.rows.some((r) => r.some((c) => leak(c.runs))) : x.k === 'list' ? leak(checklistLinesOf(x.list)) : false))
    assert.ok(!bad, f)
  }
})

/** Every run of a list, nested lines too. */
function checklistLinesOf(l: WikiList): { s: string }[] {
  return l.items.flatMap((it) => [...it.runs, ...it.sub.flatMap(checklistLinesOf)])
}

test('an unclosed checkbox list that holds no list when its section ends runs on to the page end, as the wiki draws it (Necromancer Skullcap Quests, Totemic Armor Quests)', () => {
  // opened over a paragraph in "Necromancer 1st Rank" (page-15188); at the end of the lead (page-15101)
  const necro = questGuideBlocks(page(15188))
  assert.ok(checklistSections(necro).has('Necromancer 3rd Rank'))
  assert.ok(checklistSections(necro).has('Necromancer 8th Rank'))
  assert.equal(questGuideCheckRows(necro).size, 22)
  const totem = questGuideBlocks(page(15101))
  assert.deepEqual([...checklistSections(totem)], ["Vrynn's Quests", "Kyralynn's Quests", 'Quest Drops and Zone Guide'])
  // one that has marked a list still ends with its section (the unclosed-list rule of before)
  const ends = plain('== A ==\n{{CheckboxList}}\n* one\n== B ==\n* two')
  assert.deepEqual(ends.filter((x) => x.k === 'list').map((x) => x.k === 'list' && x.check === true), [true, false])
  const runs = plain('== A ==\n{{CheckboxList}}\nwords only\n== B ==\n* two\n== C ==\n* three')
  assert.deepEqual(runs.filter((x) => x.k === 'list').map((x) => x.k === 'list' && x.check === true), [true, true])
})
