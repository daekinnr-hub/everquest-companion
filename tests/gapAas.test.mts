// Wiki Gaps' AAs tab (src/shared/gapAas.ts): each AA the game (the log, Daybreak's notes, the AA
// window) states otherwise than the wiki's Alternate Advancement page, with what the page says, what
// it should say, the evidence, and the row as the page's table writes it.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { AA_PAGE, aaGapRows } from '../src/shared/gapAas'
import { AA_CORRECTIONS } from '../src/shared/aaOfficial'
import { GAP_DOMAINS, GAP_DOMAIN_LABELS, gapActions, type GapRow } from '../src/shared/gaps'
import { gapJob } from '../src/shared/gapJob'
import { gapDomainOf } from '../src/shared/gapsViewPrefs'
import { wikiPageText } from '../src/shared/wikiPage'
import type { AaTableRow } from '../src/shared/aaTable.generated'
import type { AASpendEvent } from '../src/shared/types'

const T = Date.parse('2026-11-12T18:00:00')
const spend = (ability: string, rank?: number, cost = 1): AASpendEvent =>
  rank === undefined ? { ts: T, ability, cost } : { ts: T + rank * 1000, ability: `${ability} ${String(rank)}`, cost, rank }
const byName = (rows: GapRow[]): Map<string, GapRow> => new Map(rows.map((r) => [r.name, r]))
const fieldsOf = (r: GapRow | undefined): string[] => (r?.aaFix?.issues ?? []).map((i) => i.field)

const NO_LOG = aaGapRows([])
const ROWS = byName(NO_LOG)

test('the domain is offered as the others are', () => {
  assert.ok(GAP_DOMAINS.includes('aa'))
  assert.equal(GAP_DOMAIN_LABELS.aa, 'AAs')
  assert.equal(gapDomainOf('aa'), 'aa')
})

test('with no log, each correction the page lacks is a row; one row per AA, named as the game names it', () => {
  assert.equal(new Set(NO_LOG.map((r) => r.name)).size, NO_LOG.length, 'one row per name (Done marks and rows key on it)')
  assert.ok(NO_LOG.every((r) => r.domain === 'aa' && r.page === AA_PAGE))
  // Each row is a correction the page does not state: a page that states it lists no row (rev 215559 took up
  // Strike As One, Rampage's rank 2 price and sentences, Quick Buff's four rules, Point Blank Fire's classes).
  for (const name of ['Strike As One', 'Rampage', 'Quick Buff', 'Point Blank Fire']) assert.equal(ROWS.get(name), undefined, name)
  assert.equal(ROWS.get('Unbound Strikethrough'), undefined, 'the page names it as the notes do since rev 205653')
  assert.equal(ROWS.get('Pottery Mastery'), undefined, 'the game window shows 3/3, as the page says')
  // The page names its race rows as the game does since 2026-12-03: no rename row is left.
  assert.equal(ROWS.get('Race Reincarnation: Half Elf'), undefined)
  assert.ok(!NO_LOG.some((r) => r.aaFix?.issues.some((i) => i.field === 'name' && /Race Reincarnation/.test(i.should)) === true), 'no race rename')
  assert.deepEqual(fieldsOf(ROWS.get('Race Reincarnation: Drakkin')), ['row'])
  assert.equal(ROWS.get('Race Reincarnation: Race 18')?.aaFix?.placeholder, true)
  assert.deepEqual(fieldsOf(ROWS.get('Turn Summoned')), ['ranks', 'cost'], 'one rank at cost 3 (Malkil, 2026-12-01); timer 112 is the page\'s since rev 215559')
  assert.match(ROWS.get('Turn Summoned')?.aaFix?.wikitext ?? '', /Ability Timer\(s\): 112\. /)
  assert.equal(ROWS.get('War Cry'), undefined, "the owner's window: 108, as the page says since rev 207093")
  assert.equal(ROWS.get('Gather Party'), undefined, 'timer 99 in both windows, as the page says')
  assert.equal(ROWS.get('Fear Resistance'), undefined, 'the game window shows 4/4, as the page says')
})

test('a page that still spells a race row Class Reincarnation (as until 2026-12-03) gets its rename row', () => {
  const old: AaTableRow[] = [
    { section: 'special', name: 'Class Reincarnation: Half Dark Elf', ranks: 3, cost: '', values: ['10%', '20', '30'], text: 'This passive ability will increase the range of your tracking and map awareness by 10%.' },
    { section: 'special', name: 'Class Reincarnation: Monk', ranks: 3, cost: '', values: ['1', '2', '3'], text: 'x', hk: 'Y: z. Refresh 2:00' }
  ]
  const rows = byName(aaGapRows([], old))
  const r = rows.get('Race Reincarnation: Half Dark Elf')
  assert.equal(r?.aaFix?.wikiName, 'Class Reincarnation: Half Dark Elf')
  assert.deepEqual(r?.aaFix?.issues.map((i) => [i.field, i.says, i.should]), [['name', 'Class Reincarnation: Half Dark Elf', 'Race Reincarnation: Half Dark Elf']])
  assert.equal(r?.aaFix?.issues[0].evidence.length, 2, "the game's window, then the /alt list (#26148)")
  assert.equal(rows.get('Class Reincarnation: Monk'), undefined, 'a class row keeps its name')
})

test('a removal the page already shows is no row; one it does not show is', () => {
  assert.equal(ROWS.get('Valiant Steed'), undefined, 'the wiki already says "This AA has been removed."')
  assert.equal(ROWS.get('Abyssal Steed'), undefined)
  const table: AaTableRow[] = [{ section: 'class', class: 'Paladin', name: 'Valiant Steed', ranks: 1, cost: '9', text: 'Summons a unicorn.' }]
  const rows = aaGapRows([], table, AA_CORRECTIONS.filter((c) => c.removed === true))
  assert.equal(rows.length, 1)
  const r = rows[0]
  assert.equal(r.name, 'Valiant Steed')
  assert.deepEqual(r.aaFix?.issues.map((i) => [i.says, i.should]), [['the AA as current', 'the AA marked removed']])
  assert.equal(r.aaFix?.wikitext, '| <s>Valiant Steed</s> || 1 || 9 || <s>Summons a unicorn.</s> This AA has been removed.')
})

test('each row says what the page says, what it should say, and the evidence with its URL', () => {
  // On the pages as they stood before rev 215559 (which states both), with the corrections they took then.
  const DESTRUCTION_NOTES = { by: 'notes' as const, date: '2026-12-15', where: 'https://www.everquestlegends.com/patch-notes/eql-update-notes-12-15-2026' }
  const WINDOW = { by: 'game' as const, date: '2026-11-25', where: "the game's AA window and /alternateadv list" }
  const old: AaTableRow[] = [
    { section: 'class', class: 'Wizard', name: 'Unbound Destruction', ranks: 3, cost: '0', text: 'by 2/4/6%. Requirements: Level 12/30/50.' },
    { section: 'archetype', name: 'Rampage', ranks: 4, cost: '5/?/5/?', text: 'x. Requirements: Level 30.' }
  ]
  const rows = byName(aaGapRows([], old, [
    { name: 'Unbound Destruction', class: 'Wizard', source: DESTRUCTION_NOTES, tip: "Daybreak's 2026-12-15 notes: rank 4 is granted automatically, at no cost.", ranks: 4, costAt: { rank: 4, cost: 0 }, levelAt: { rank: 4, level: 55 } },
    { name: 'Rampage', source: WINDOW, tip: "The game's AA window shows Rampage rank 2 costing 4 points.", ranks: 2, costAt: { rank: 2, cost: 4 } }
  ]))
  const destruction = rows.get('Unbound Destruction') as GapRow
  const [ranks] = destruction.aaFix?.issues ?? []
  assert.deepEqual([ranks.field, ranks.says, ranks.should], ['ranks', '3 ranks', '4 ranks'])
  assert.deepEqual(ranks.evidence, ["Daybreak's 2026-12-15 notes: https://www.everquestlegends.com/patch-notes/eql-update-notes-12-15-2026"])
  assert.equal(destruction.details.samples[0], "Page: 3 ranks. Should be: 4 ranks. Evidence: Daybreak's 2026-12-15 notes: https://www.everquestlegends.com/patch-notes/eql-update-notes-12-15-2026.")
  const [cost] = (rows.get('Rampage') as GapRow).aaFix?.issues ?? []
  assert.deepEqual([cost.says, cost.should], ['cost 5/?/5/?', 'cost 5/4/5/?'], "the page's ranks 1 and 3, the window's rank 2")
  assert.ok(cost.evidence.includes("the game's AA window and /alternateadv list, 2026-11-25"))
  // On the live page: Unbound Alacrity's rank 4, from the owner's log.
  const [alacrity] = ROWS.get('Unbound Alacrity')?.aaFix?.issues ?? []
  assert.deepEqual([alacrity.field, alacrity.says, alacrity.should], ['ranks', '3 ranks', '4 ranks'])
  assert.match(alacrity.evidence[0], /^the owner's log at the level-55 ding .*, 2026-12-09$/)
})

test("a row's dates and kinds are its sources'; a second source joins the same issue", () => {
  // Unbound Alacrity: the list's value (12-08), the log's rank 4 (12-09).
  const alacrity = ROWS.get('Unbound Alacrity') as GapRow
  assert.deepEqual([alacrity.first, alacrity.last, alacrity.kinds], ['2026-12-08', '2026-12-09', ['listed']])
  // Strike As One before rev 215559 stated it: the game's list and Daybreak's 08-25 notes, one issue.
  const strikeAdd = { section: 'class' as const, class: 'Beastlord', name: 'Strike As One', ranks: 1, cost: '6', text: 'x. Requirements: Level 35.' }
  const strike = aaGapRows([], [], [
    { name: 'Strike As One', class: 'Beastlord', source: { by: 'game', date: '2026-11-25', where: "the game's AA window and /alternateadv list" }, tip: "The game's AA list shows Strike As One at cost 6; the wiki lacks it.", add: strikeAdd },
    { name: 'Strike As One', class: 'Beastlord', source: { by: 'notes', date: '2026-08-25', where: 'https://www.everquestlegends.com/patch-notes/eql-update-notes-8-25-2026' }, tip: "Daybreak's 2026-08-25 notes added Strike As One at level 35.", confirms: true }
  ])[0]
  assert.deepEqual([strike.first, strike.last, [...strike.kinds].sort()], ['2026-08-25', '2026-11-25', ['announced', 'listed']])
  assert.equal(strike.aaFix?.issues[0].evidence.length, 2, "the game's list, then Daybreak's 08-25 notes")
})

test("KUNARK (2026-12-08): each new row and each raised top was a row, until the page stated it (rev 215559)", () => {
  // The page states every new row (each class row under its own class), every raised top and the window's prices.
  for (const name of ['Energetic Attunement', 'Innate Enlightenment', 'Strikethrough', 'Rabid Bear', 'Virulent Paralysis', 'Living Shield', 'Technique of Master Wu', 'Distant Strike', 'Planar Power', 'Radiant Cure', 'Purify Body', 'Improved Mend', 'First Aid', 'Burst of Power', 'Area Taunt']) {
    assert.equal(ROWS.get(name), undefined, name)
  }
  // A new row the page lacks, in the page's own layout (Rabid Bear as it was until rev 215559).
  const bear = { section: 'class' as const, class: 'Warrior/Monk/Shaman', name: 'Rabid Bear', ranks: 4, cost: '5/?/?/?', text: 'Rabid Bear I, when activated, x. Feral Bite I deals 285 damage. Ability Timer(s): 3. Requirements: Level 51/?/?/?.' }
  const row = aaGapRows([], [], [{ name: 'Rabid Bear', class: 'Warrior/Monk/Shaman', source: { by: 'game', date: '2026-12-08', where: "the owner's /alternateadv list (10:05:24 and 10:33:29)" }, tip: "In the game's /alt list and AA window, not the wiki: Rabid Bear.", add: bear, onPage: /Requirements:/i }])[0]
  assert.deepEqual(fieldsOf(row), ['row'])
  assert.match(wikiPageText(row, [], {}), /^\|-\n\| Rabid Bear \|\| 4 \|\| 5\/\?\/\?\/\? \|\| Rabid Bear I, when activated, .* Feral Bite I deals 285 damage\. Ability Timer\(s\): 3\. Requirements: Level 51\/\?\/\?\/\?\.\n$/)
})

test("an Unbound rank's value the page leaves at `?` and the owner's lists print is a row (2026-12-16)", () => {
  // Wrath, Cascade and Companion: the page prints the lists' values since rev 215559, no row.
  for (const name of ['Unbound Wrath', 'Unbound Cascade', 'Unbound Companion']) assert.equal(ROWS.get(name), undefined, name)
  // Alacrity's rank 4 is missing on the page altogether: the raise and the value make one line.
  const alacrity = ROWS.get('Unbound Alacrity')
  assert.deepEqual(fieldsOf(alacrity), ['ranks', 'cost', 'text'])
  assert.deepEqual(alacrity?.aaFix?.issues.find((i) => i.field === 'text')?.should, "the Description gives rank 4's value, 12")
  assert.match(alacrity?.aaFix?.wikitext ?? '', /\|\| 4 \|\| 0\/0\/0\/0 \|\| Gives a passive 3\/6\/10\/12% /)
})

test("Copy gives the row in the page's own layout; the chip opens the AA page's editor", () => {
  const alacrity = ROWS.get('Unbound Alacrity') as GapRow
  assert.equal(wikiPageText(alacrity, [], {}), '| Unbound Alacrity || 4 || 0/0/0/0 || Gives a passive 3/6/10/12% increase in your current and maximum haste value. Requirements: Level 12/30/50/55.\n')
  const drakkin = ROWS.get('Race Reincarnation: Drakkin') as GapRow
  assert.equal(wikiPageText(drakkin, [], {}), '|-\n| Race Reincarnation: Drakkin || ? || ? || ? || \n')
  const [chip] = gapActions(alacrity, 'unchecked')
  assert.deepEqual([chip.label, chip.href], ['Fix AA page', 'https://eqlwiki.com/index.php?title=Alternate_Advancement&action=edit'])
  assert.match(chip.why, /^Monk Class AAs, row Unbound Alacrity: 4 ranks \(page: 3 ranks\);/)
  assert.equal(gapActions(ROWS.get('Race Reincarnation: Race 18') as GapRow, 'unchecked')[0].label, 'Check AA page')
  assert.equal(gapJob(alacrity), 'update')
})

test('the log: an AA the page lacks, with its ranks and costs, dated by its lines', () => {
  const rows = aaGapRows([spend('Mystic Ward', undefined, 3), spend('Mystic Ward', 2, 6)], [], [])
  assert.equal(rows.length, 1)
  const r = rows[0]
  assert.deepEqual([r.name, r.kinds, r.count, r.aaFix?.section, r.aaFix?.wikiName], ['Mystic Ward', ['trained'], 2, null, null])
  assert.equal(r.aaFix?.wikitext, '|-\n| Mystic Ward || 2 || 3/6 || ')
  assert.deepEqual(r.aaFix?.issues[0].evidence, ['Your log: Mystic Ward rank 2, 2026-11-12'])
  assert.deepEqual([r.first, r.last], ['2026-11-12 18:00:00', '2026-11-12 18:00:02'])
})

test('the log: a name the page spells otherwise (a near match), and a rank above the page count', () => {
  const table: AaTableRow[] = [
    { section: 'general', name: 'Fear Resistence', ranks: 4, cost: '2/4/6/9', text: 'x' },
    { section: 'general', name: 'Combat Fury', ranks: 4, cost: '1/2/3/4', text: 'y. Requirements: Level 1.' }
  ]
  const rows = byName(aaGapRows([spend('Fear Resistance'), spend('Combat Fury', 5, 6)], table, []))
  const fear = rows.get('Fear Resistance')
  assert.deepEqual(fear?.aaFix?.issues.map((i) => [i.field, i.says, i.should]), [['name', 'Fear Resistence', 'Fear Resistance']])
  assert.equal(fear?.aaFix?.wikitext, '| Fear Resistance || 4 || 2/4/6/9 || x')
  const fury = rows.get('Combat Fury')
  assert.deepEqual(fury?.aaFix?.issues.map((i) => [i.says, i.should]), [['4 ranks', '5 ranks, cost 1/2/3/4/6']])
  assert.equal(fury?.aaFix?.wikitext, '| Combat Fury || 5 || 1/2/3/4/6 || y. Requirements: Level 1.')
})

test('the log joins a correction of the same AA as more evidence, never a second row', () => {
  // Unbound Alacrity: the page's 3 ranks, the log's rank 4 (Purify Body was this example until the page stated its 4 ranks, rev 215559).
  const rows = aaGapRows([spend('Unbound Alacrity', 4, 0), spend('Turn Summoned', undefined, 3), spend('Strike As One', undefined, 6)])
  const by = byName(rows)
  assert.equal(new Set(rows.map((r) => r.name)).size, rows.length)
  assert.ok(by.get('Unbound Alacrity')?.aaFix?.issues[0].evidence.some((e) => e.startsWith('Your log: Unbound Alacrity rank 4')))
  assert.ok(by.get('Unbound Alacrity')?.kinds.includes('trained'))
  assert.ok(by.get('Turn Summoned')?.aaFix?.issues.some((i) => i.evidence.some((e) => e.startsWith('Your log: Turn Summoned'))))
  assert.equal(by.get('Strike As One'), undefined, 'the page states it: the log adds no row')
})

test("the Special AAs header is one row (timer 90, refresh 2 minutes); the class rows' notes add none", () => {
  const head = ROWS.get('Special AAs header') as GapRow
  assert.deepEqual(head.aaFix?.issues.map((i) => [i.field, i.says]), [['header', 'HK Share CoolDown on 90sec timer']])
  assert.match(head.aaFix?.issues[0].should ?? '', /share ability timer 90; each refreshes in 2 minutes \(seen on Warrior, Monk, Shaman\)/)
  assert.equal(wikiPageText(head, [], {}), '! Name !! Ranks I !! Rank II !! Rank III !! Description !! HK (shared ability timer 90, refresh 2:00)\n')
  assert.match(gapActions(head, 'unchecked')[0].why, /^The Special AAs table header: /)
  assert.equal(ROWS.get('Class Reincarnation: Warrior'), undefined)
})

test("Completionist: the wiki's row lacks rank 3's hotkey, so Wiki Gaps lists it; the client-file tags add no row", () => {
  const comp = NO_LOG.find((r) => r.name === 'Reincarnation: Class Completionist')
  assert.deepEqual(comp?.aaFix?.issues.map((i) => i.field), ['hk'], 'its Kunark name (#26200) is the page\'s since rev 215559')
  assert.match(comp?.aaFix?.issues[0].should ?? '', /Improved Ranger Gate/)
  assert.ok(!NO_LOG.some((r) => r.name === 'Class Reincarnation: Warrior'), 'tab-only sources stay off Wiki Gaps')
})
