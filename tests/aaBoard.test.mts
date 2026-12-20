// The Alt. Advancement tab for a class combination (src/shared/aaBoard.ts), what to buy next
// (aaRecommend.ts), what the AAs add up to (aaStats.ts) and where a row links (aaLinks.ts).

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { withGranted } from '../src/shared/aaGranted'
import { rankAas, rankAasFrom, type AaPicks, type AaRanked } from '../src/shared/aaRanks'
import { AA_WIKI_ORDER, aaBoard, aaComboMax, aaFit, aaJumpView, aaLeft, aaPlanDelta, aaScopeHidden, aaSearchGroups, aaSortGroups, aaSpent, aaStartLevel, aaTabCount, aaTabGroups, aaWithinLevel, type AaBoardRow, type AaCombo } from '../src/shared/aaBoard'
import { aaNotForPoints, aaRecFit, aaRecommend } from '../src/shared/aaRecommend'
import { aaSigned, aaStatTotals } from '../src/shared/aaStats'
import { aaActivation, aaLinks } from '../src/shared/aaLinks'
import type { ClassAbbr } from '../src/shared/classCombo'
import type { AASpendEvent } from '../src/shared/types'

const OWN: ClassAbbr[] = ['WAR', 'SHM', 'MNK']
const own: AaCombo = { classes: OWN, own: true }
const ranked = (picks: AaPicks = {}, classes: readonly ClassAbbr[] = OWN): AaRanked[] => withGranted(rankAas([], picks), { level: 50, classes })
const find = (board: readonly AaBoardRow[], key: string, cls?: string): AaBoardRow => {
  const b = board.find((x) => x.r.key === key && (cls === undefined || x.r.row.class === cls))
  assert.ok(b, key)
  return b
}

/** Every rank the owner's combo can buy, picked to the top: the owner's WAR/SHM/MNK, all maxed. */
function maxedPicks(): AaPicks {
  const out: Record<string, number> = {}
  for (const b of aaBoard(ranked(), own)) if (b.buyable) out[b.r.key] = b.max
  return out
}

test('USABLE: General and Special for everyone, Class by class, Archetype by the measured lists', () => {
  const board = aaBoard(ranked(), own)
  assert.equal(find(board, 'Packrat').usable, true)
  assert.equal(find(board, 'Banestrike').usable, true)
  assert.equal(find(board, 'Unbound Wrath').usable, true)
  assert.equal(find(board, 'Lay on Hands').fit, 'other')
  assert.equal(find(board, 'Exodus').fit, 'other')
  assert.equal(find(board, 'Rampage').usable, true, 'Warrior has it')
})

test('PLANNING: Point Blank Fire is only for RNG, ROG, MNK and BER (Daybreak 2026-09-22)', () => {
  for (const [classes, want] of [[['RNG'], 'mine'], [['ROG'], 'mine'], [['MNK'], 'mine'], [['BER'], 'mine'], [['SHM', 'CLR'], 'other'], [['WAR'], 'other']] as const) {
    const r = ranked({}, classes).find((x) => x.key === 'Point Blank Fire')!
    assert.equal(aaFit(r, { classes, own: false }), want, classes.join('/'))
  }
})

test('PLANNING: ranks carry over where the combo can use them; the rest are flagged and left out', () => {
  const picks = maxedPicks()
  const planned = aaBoard(ranked(picks, ['WAR', 'CLR', 'WIZ']), { classes: ['WAR', 'CLR', 'WIZ'], own: false })
  assert.equal(find(planned, 'Packrat').r.rank, 10, 'General carries')
  assert.equal(find(planned, 'Unbound Wrath').usable, true)
  assert.equal(find(planned, 'Unbound Alacrity').usable, false, 'a Monk AA is not a WAR/CLR/WIZ one')
  assert.equal(find(planned, 'Unbound Boon').r.rank, 3, 'a free Cleric AA is granted at the level')
  assert.equal(find(planned, 'Unbound Boon').r.source, 'granted')
  const delta = aaPlanDelta(planned, aaBoard(ranked(picks), own))
  assert.ok(delta.adds > 0 && delta.points > 0)
  assert.ok(delta.drops > 0)
})

test('TOP RANK by class: Steadfast Will 8 for tanks, 7 for Monks and Rangers, 6 for the rest; Rampage 4 for WAR and BER (2 before Kunark)', () => {
  const r = ranked().find((x) => x.key === 'Steadfast Will')!
  assert.equal(aaComboMax(r, ['WAR']), 8)
  assert.equal(aaComboMax(r, ['MNK', 'SHM']), 7)
  assert.equal(aaComboMax(r, ['CLR', 'WIZ']), 6)
  const ramp = ranked().find((x) => x.key === 'Rampage')!
  assert.equal(aaComboMax(ramp, ['WAR']), 4, "the owner's window, 2026-12-08: 2/4")
  assert.equal(aaComboMax(ramp, ['SHM', 'CLR']), 1)
  assert.equal(aaComboMax({ ...r, rank: 8 }, ['CLR']), 8, 'a held rank is never cut')
})

test("THE OWNER'S WAR/SHM/MNK, all maxed: nothing left to buy, nothing recommended, Banestrike not bought with points", () => {
  const board = aaBoard(ranked(maxedPicks()), own)
  assert.deepEqual(aaLeft(board), { count: 0, points: 0, unknown: false })
  const recs = aaRecommend(board, 20)
  assert.equal(recs.items.length, 0)
  assert.equal(recs.used, 0)
  assert.equal(find(board, 'Pottery Mastery').max, 3)
  assert.deepEqual(aaNotForPoints(board).banestrike, { rank: 0, max: 4 })
})

test('RECOMMENDATIONS: cheapest next rank first; the plan says how far the points go', () => {
  const picks = { ...maxedPicks(), 'Innate Regeneration': 3, Packrat: 8 }
  const board = aaBoard(ranked(picks), own)
  const recs = aaRecommend(board, 5)
  assert.deepEqual(recs.items.map((i) => [i.b.r.key, i.next, i.toMax]), [['Packrat', 1, 2], ['Innate Regeneration', 2, 15]])
  // 5 points: Packrat 9 (1), Packrat 10 (1), Regen 4 (2); Regen 5 costs 3, more than the 1 left.
  assert.equal(recs.used, 4)
  assert.equal(aaRecFit(recs.items[0], 5), 'fits your 5 points')
  assert.equal(aaRecFit(recs.items[1], 5), 'fits to rank 4')
  assert.equal(recs.items[1].gives, '+4')
  assert.equal(recs.total, 17)
})

test('TAB COUNTS: maxed of usable and their points; a search counts its matches', () => {
  const board = aaBoard(ranked({ ...maxedPicks(), 'Innate Regeneration': 3 }), own)
  const general = aaTabCount(board, 'general', { scope: 'usable', query: '' })
  assert.equal(general.of - general.maxed, 1)
  assert.equal(general.points.total - general.points.spent, 15)
  assert.equal(aaTabCount(board, 'archetype', { scope: 'usable', query: 'crit' }).matches, 5)
  assert.ok((aaTabCount(board, 'archetype', { scope: 'all', query: 'crit' }).matches ?? 0) >= 5)
})

test('LISTS: Archetype splits mine and, with All, the rest; Class groups by class; search spans every tab', () => {
  const board = aaBoard(ranked(), own)
  const usable = aaTabGroups(board, 'archetype', OWN, { scope: 'usable', query: '' })
  assert.deepEqual(usable.map((g) => g.kind), ['mine'])
  const all = aaTabGroups(board, 'archetype', OWN, { scope: 'all', query: '' })
  assert.deepEqual(all.map((g) => g.kind), ['mine', 'other'])
  assert.ok(all[1].rows.some((b) => b.r.key === 'Exodus'))
  const classes = aaTabGroups(board, 'class', OWN, { scope: 'usable', query: '' })
  // The page names each Kunark class row's class since rev 215559: no unsplit Warrior/Monk/Shaman group.
  assert.deepEqual(classes.map((g) => g.title), ['Warrior', 'Shaman', 'Monk'])
  const allClasses = aaTabGroups(board, 'class', OWN, { scope: 'all', query: '' })
  assert.ok(allClasses.some((g) => g.title === 'Bard · not for WAR/SHM/MNK' && g.kind === 'other'))
  const search = aaSearchGroups(board, 'usable', 'pottery')
  assert.deepEqual(search.map((g) => [g.title, g.rows.map((b) => b.r.key)]), [['General', ['Crafting Mastery', 'Pottery Mastery']]])
  assert.equal(aaSearchGroups(board, 'usable', 'evac').length, 0, 'Exodus is not usable')
  assert.equal(aaSearchGroups(board, 'all', 'group evac')[0].rows[0].r.key, 'Exodus', 'the effect label is searched')
})

test("KUNARK'S NEW CLASS AAS (2026-12-08): each its class's since the page split them (rev 215559); an unsplit row is the combo's own with all three, may apply with one", () => {
  const board = aaBoard(ranked(), own)
  for (const [key, cls] of [['Rabid Bear', 'Shaman'], ['Virulent Paralysis', 'Shaman'], ['Living Shield', 'Warrior'], ['Technique of Master Wu', 'Monk'], ['Distant Strike', 'Monk']] as const) {
    const b = find(board, key)
    assert.deepEqual([b.r.row.class, b.fit, b.buyable], [cls, 'mine', true], key)
  }
  const war = aaBoard(ranked({}, ['WAR', 'CLR']), { classes: ['WAR', 'CLR'], own: true })
  assert.deepEqual([find(war, 'Rabid Bear').fit, find(war, 'Living Shield').fit], ['other', 'mine'])
  // The rule for a row the window places only within the combo (KUNARK_UNSPLIT_CLASS), on Rabid Bear as it read until rev 215559.
  const bear = ranked().find((x) => x.key === 'Rabid Bear')!
  const unsplit = { ...bear, row: { ...bear.row, class: 'Warrior/Monk/Shaman' } }
  assert.equal(aaFit(unsplit, own), 'mine')
  assert.equal(aaFit(unsplit, { classes: ['WAR', 'CLR'], own: true }), 'mayApply')
  assert.equal(aaFit(unsplit, { classes: ['WIZ', 'CLR'], own: true }), 'other')
  // Level 51 from the Next Rank panel, never 1; the level filter keeps them out below 51.
  for (const key of ['Rabid Bear', 'Distant Strike', 'Planar Power', 'Strikethrough']) {
    assert.equal(aaStartLevel(find(board, key)), 51, key)
    assert.deepEqual([aaWithinLevel(find(board, key), 50), aaWithinLevel(find(board, key), 51)], [false, true], key)
  }
  // Strikethrough at 1/3: rank 2 costs 3 and gives +15% (the window); rank 3 unknown.
  const st = find(aaBoard(ranked({ Strikethrough: 1 }), own), 'Strikethrough')
  assert.deepEqual([st.r.rank, st.max, st.cost?.next, st.effect.values], [1, 3, 3, ['+10%', '+15%', '?']])
  // Raised tops read as the window shows them, never maxed short of the Max.
  const raised = aaBoard(ranked({ 'Burst of Power': 3, 'Innate Eminence': 5 }), own)
  assert.deepEqual([find(raised, 'Burst of Power').max, find(raised, 'Burst of Power').buyable, find(raised, 'Burst of Power').cost?.next], [12, true, 11])
  assert.deepEqual([find(raised, 'Innate Eminence').max, find(raised, 'Innate Eminence').cost?.next], [15, 3])
})

test('SCOPE HIDDEN: "Usable by these classes" says how many rows it keeps off a sub-tab and a search; All AAs brings them back', () => {
  const board = aaBoard(ranked(), own)
  const rows = (section: 'archetype' | 'class', scope: 'usable' | 'all', query = ''): number => aaTabGroups(board, section, OWN, { scope, query }).reduce((n, g) => n + g.rows.length, 0)
  for (const section of ['archetype', 'class'] as const) {
    const hidden = aaScopeHidden(board, OWN, { scope: 'usable', query: '' }, section)
    assert.ok(hidden > 0, section)
    assert.equal(rows(section, 'usable') + hidden, rows(section, 'all'), `${section}: All AAs lists exactly the hidden rows`)
    assert.equal(aaScopeHidden(board, OWN, { scope: 'all', query: '' }, section), 0, `${section}: nothing hidden with All`)
  }
  // Only what the search and the level filter would list: a search for Exodus hides that one row.
  assert.equal(aaScopeHidden(board, OWN, { scope: 'usable', query: 'exodus' }, 'archetype'), 1)
  assert.equal(aaScopeHidden(board, OWN, { scope: 'usable', query: 'pottery' }, 'general'), 0, 'General is for everyone')
  // The search across every tab (no section).
  assert.equal(aaScopeHidden(board, OWN, { scope: 'usable', query: 'group evac' }), aaSearchGroups(board, 'all', 'group evac').reduce((n, g) => n + g.rows.length, 0))
  assert.equal(aaScopeHidden(board, OWN, { scope: 'usable', query: 'pottery' }), 0)
})

test('LEVEL FILTER: rank 1 by the wiki; a row whose level the text does not state clearly stays in', () => {
  const board = aaBoard(ranked(), own)
  assert.equal(aaStartLevel(find(board, 'Full Potential')), 50)
  assert.equal(aaStartLevel(find(board, 'Widened Perception')), 25)
  assert.equal(aaStartLevel(find(board, 'Mana Burn')), 45, 'not the 3 of "Mental Clarity at Level 3"')
  assert.equal(aaWithinLevel(find(board, 'Full Potential'), 10), false)
  assert.equal(aaWithinLevel(find(board, 'Full Potential'), null), true, 'no filter')
  const unread = board.find((b) => aaStartLevel(b) === null)
  if (unread !== undefined) assert.equal(aaWithinLevel(unread, 1), true)
  const general = aaTabGroups(board, 'general', OWN, { scope: 'usable', query: '', maxLevel: 10 }).flatMap((g) => g.rows.map((b) => b.r.key))
  assert.ok(general.includes('Packrat'))
  assert.ok(!general.includes('Full Potential') && !general.includes('Widened Perception'))
  const others = aaTabGroups(board, 'class', OWN, { scope: 'all', query: '', maxLevel: 9 })
  assert.ok(!others.some((g) => g.rows.some((b) => b.r.key === 'Mana Burn')))
  assert.ok(others.some((g) => g.title === 'Bard · not for WAR/SHM/MNK' && g.rows.some((b) => b.r.key === 'Scribble Notes')))
  const unfiltered = aaTabCount(board, 'general', { scope: 'usable', query: '' })
  const filtered = aaTabCount(board, 'general', { scope: 'usable', query: '', maxLevel: 10 })
  assert.equal(unfiltered.of - filtered.of, 4, 'Full Potential, Widened Perception and the Kunark pair at 51 (Energetic Attunement, Planar Power) drop out')
  assert.equal(aaSearchGroups(board, 'usable', 'loadout', 10).length, 0)
  assert.equal(aaSearchGroups(board, 'usable', 'loadout', 25).length, 1)
})

test('SORT: by level or name inside each group, groups kept in place; the wiki order by default', () => {
  const board = aaBoard(ranked(), own)
  const groups = aaTabGroups(board, 'class', OWN, { scope: 'usable', query: '' })
  assert.deepEqual(aaSortGroups(groups, AA_WIKI_ORDER), groups)
  const up = aaSortGroups(groups, { key: 'level', dir: 'asc' })
  assert.deepEqual(up.map((g) => g.title), groups.map((g) => g.title), 'a class stays a class')
  for (const g of up) {
    const levels = g.rows.map((b) => aaStartLevel(b)).filter((l): l is number => l !== null)
    assert.deepEqual(levels, [...levels].sort((a, b) => a - b))
  }
  const down = aaSortGroups(groups, { key: 'level', dir: 'desc' })
  for (const g of down) {
    const levels = g.rows.map((b) => aaStartLevel(b)).filter((l): l is number => l !== null)
    assert.deepEqual(levels, [...levels].sort((a, b) => b - a))
  }
  const names = aaSortGroups(groups, { key: 'name', dir: 'asc' })[0].rows.map((b) => b.r.key)
  assert.deepEqual(names, [...names].sort((a, b) => a.localeCompare(b)))
})

test('WHAT YOUR AAS GIVE YOU: totals from held usable ranks, race and class lines included', () => {
  const picks = { 'Innate Eminence': 5, 'Combat Stability': 3, 'Physical Enhancement': 1, 'Race Reincarnation: Half Elf': 1, 'Race Reincarnation: Iksar': 1, 'Class Reincarnation: Warrior': 2, 'Innate Spell Resistance': 5 }
  const groups = aaStatTotals(aaBoard(ranked(picks), own))
  const line = (stat: string) => groups.flatMap((g) => g.lines).find((l) => l.stat === stat)
  assert.equal(line('All 7 attributes')?.total, 10)
  assert.equal(line('Stat cap')?.total, 3)
  assert.equal(line('Cold, disease, fire, magic, poison')?.total, 13)
  assert.equal(line('AC soft cap')?.total, 12)
  assert.equal(line('Base AC')?.total, 5)
  assert.equal(line('HP regen')?.total, 2)
  // Innate Fighters Tenacity is granted at 50: -5, the Warrior line -4.
  assert.equal(line('Melee damage taken')?.total, -9)
  assert.deepEqual(line('Melee damage taken')?.from.map((f) => f.name), ['Warrior line', 'Innate Fighters Tenacity'])
  assert.equal(aaSigned(-9, '%'), '-9%')
  assert.equal(groups[0].group, 'Attributes')
})

test('WHAT YOUR AAS GIVE YOU: another combo shows only what its AAs add, no change against your own', () => {
  const picks = maxedPicks()
  const planned = aaBoard(ranked(picks, ['WAR', 'CLR', 'WIZ']), { classes: ['WAR', 'CLR', 'WIZ'], own: false })
  const lines = aaStatTotals(planned).flatMap((g) => g.lines)
  assert.equal(lines.find((l) => l.stat === 'Haste'), undefined, 'a Monk AA adds nothing to WAR/CLR/WIZ')
  assert.ok(lines.every((l) => !('diff' in l) && !('gone' in l)))
  assert.equal(lines.find((l) => l.stat === 'Mana cost')?.total, -10, 'a reduction keeps its minus')
})

const T = Date.parse('2026-11-12T18:00:00')
const spend = (ability: string, rank: number): AASpendEvent =>
  rank === 1 ? { ts: T, ability, cost: 1 } : { ts: T + rank, ability: `${ability} ${String(rank)}`, cost: 1, rank }
const climb = (ability: string, top: number): AASpendEvent[] => Array.from({ length: top }, (_, i) => spend(ability, i + 1))
/** The owner's own purchases, then ones from loadouts played before (a Ranger's, a Paladin's, a Bard's, a Berserker's). */
const MINE = [...climb('Combat Fury', 3), ...climb('Unbound Alacrity', 3)]
const BEFORE = [...climb("Hunter's Attack Power", 13), ...climb('Lay on Hands', 8), ...climb('Unbound Versatility', 1), ...climb('Unbound Fury', 2)]
const FOREIGN = ["Hunter's Attack Power", 'Lay on Hands', 'Unbound Versatility', 'Unbound Fury']
const logBoard = (spends: AASpendEvent[], combo: AaCombo = own): AaBoardRow[] => aaBoard(withGranted(rankAas(spends, {}), { level: 50, classes: combo.classes }), combo)

test("ANOTHER LOADOUT'S AAS: kept, marked, shown only with All, and out of every count, stat and recommendation", () => {
  const board = logBoard([...MINE, ...BEFORE])
  const clean = logBoard(MINE)
  for (const key of FOREIGN) {
    const b = find(board, key)
    assert.equal(b.usable, false, key)
    assert.equal(b.elsewhere, true, key)
  }
  assert.equal(find(board, "Hunter's Attack Power").r.rank, 13, 'the log wins for what was bought')
  assert.deepEqual(aaTabCount(board, 'class', { scope: 'usable', query: '' }), aaTabCount(clean, 'class', { scope: 'usable', query: '' }))
  assert.deepEqual(aaLeft(board), aaLeft(clean))
  assert.deepEqual(aaRecommend(board, 20).items.map((i) => i.b.r.key), aaRecommend(clean, 20).items.map((i) => i.b.r.key))
  assert.deepEqual(aaStatTotals(board), aaStatTotals(clean))
  assert.ok(aaStatTotals(board).flatMap((g) => g.lines).every((l) => l.from.every((f) => !FOREIGN.includes(f.key))))
  const usable = aaTabGroups(board, 'class', OWN, { scope: 'usable', query: '' })
  assert.deepEqual(usable.map((g) => g.title), ['Warrior', 'Shaman', 'Monk'])
  const ranger = aaTabGroups(board, 'class', OWN, { scope: 'all', query: '' }).find((g) => g.title === 'Ranger · not for WAR/SHM/MNK')
  assert.equal(ranger?.kind, 'other')
  assert.ok(ranger?.rows.some((b) => b.r.key === "Hunter's Attack Power" && b.elsewhere))
  assert.equal(aaSearchGroups(board, 'usable', 'lay on hands').length, 0)
  assert.equal(aaSearchGroups(board, 'all', 'lay on hands')[0].rows[0].elsewhere, true)
  // The owner's own rows are unchanged.
  assert.deepEqual([find(board, 'Unbound Alacrity').r.rank, find(board, 'Unbound Alacrity').usable], [3, true])
  assert.deepEqual([find(board, 'Combat Fury').r.rank, find(board, 'Combat Fury').elsewhere], [3, false])
})

test("ANOTHER LOADOUT'S AAS: a planned combo that has them counts them, unmarked; with no classes known the log's ranks count", () => {
  const planned = logBoard([...MINE, ...BEFORE], { classes: ['RNG', 'PAL', 'BRD'], own: false })
  assert.deepEqual([find(planned, "Hunter's Attack Power").usable, find(planned, "Hunter's Attack Power").elsewhere], [true, false])
  assert.equal(find(planned, 'Unbound Fury').elsewhere, false, 'planning marks nothing as another loadout')
  const unknown = logBoard([...MINE, ...BEFORE], { classes: [], own: true })
  assert.equal(find(unknown, 'Lay on Hands').usable, true)
})

test('LINKS: masteries to their workbench, stat AAs to Best in slot, activated AAs to Timers, corrections to Wiki Gaps', () => {
  const board = aaBoard(ranked(), own)
  const labels = (key: string): string[] => aaLinks(find(board, key).r.row, key).map((l) => l.label)
  assert.deepEqual(labels('Pottery Mastery'), ['Pottery'])
  assert.deepEqual(labels('Innate Eminence'), ['Best in slot'], 'the page states its Kunark top since rev 205653: no correction left')
  assert.ok(!labels('First Aid').includes('Wiki Gaps · AAs'), 'the page states the window price of rank 7 since rev 215559: no correction left')
  assert.ok(labels('Unbound Alacrity').includes('Wiki Gaps · AAs'), "the log's rank 4 the page lacks is a correction")
  assert.deepEqual(labels('Mnemonic Retention'), ['Spells'])
  assert.deepEqual(labels('Gather Party'), ['Timers · 6 h'])
  assert.ok(!labels('Rampage').includes('Wiki Gaps · AAs'), 'the page states the window since rev 215559')
  assert.ok(labels('Race Reincarnation: Half Elf').includes('Leveling · reincarnations'))
  assert.deepEqual(labels('Banestrike'), ['Slayer achievements'])
  assert.deepEqual(aaActivation('Ability Activation ID: 109 - Refresh Time: 0:10:00 - Ability Timer(s): 81. x'), { refresh: '10 min', timer: 81 })
})

test('QUICK EVACUATION (a Druid and a Wizard row) is one AA for a DRU/WIZ combo: left, spent, tab count and the plan count it once', () => {
  const dw: ClassAbbr[] = ['DRU', 'WIZ']
  const combo: AaCombo = { classes: dw, own: true }
  for (const picks of [{}, { 'Quick Evacuation': 2 }] as AaPicks[]) {
    const board = aaBoard(ranked(picks, dw), combo)
    assert.equal(board.filter((b) => b.r.key === 'Quick Evacuation' && b.usable).length, 2, 'both rows stay listed')
    // The same board with the Wizard twin taken out: what one AA should add up to.
    const once = board.filter((b) => !(b.r.key === 'Quick Evacuation' && b.r.row.class === 'Wizard'))
    assert.deepEqual(aaLeft(board), aaLeft(once))
    assert.deepEqual(aaSpent(board), aaSpent(once))
    assert.deepEqual(aaTabCount(board, 'class', { scope: 'usable', query: '', maxLevel: null }), aaTabCount(once, 'class', { scope: 'usable', query: '', maxLevel: null }))
    const recs = aaRecommend(board, 40)
    assert.equal(recs.items.filter((i) => i.b.r.key === 'Quick Evacuation').length, 1)
    assert.deepEqual([recs.used, recs.total], [aaRecommend(once, 40).used, aaRecommend(once, 40).total])
    // Planning DRU/WIZ from the owner's WAR/SHM/MNK: the plan header's adds and points count it once.
    const planned = aaBoard(ranked(picks, dw), { classes: dw, own: false })
    const plannedOnce = planned.filter((b) => !(b.r.key === 'Quick Evacuation' && b.r.row.class === 'Wizard'))
    const ownBoard = aaBoard(ranked(picks), own)
    assert.deepEqual(aaPlanDelta(planned, ownBoard), aaPlanDelta(plannedOnce, ownBoard))
    // Planning WIZ from a Druid: the Wizard row is the AA the Druid already has, so it is neither added nor dropped.
    const wiz = aaBoard(ranked(picks, ['WIZ']), { classes: ['WIZ'], own: false })
    const dru = aaBoard(ranked(picks, ['DRU']), { classes: ['DRU'], own: true })
    const noQe = (brd: readonly AaBoardRow[]): AaBoardRow[] => brd.filter((b) => b.r.key !== 'Quick Evacuation')
    assert.deepEqual(aaPlanDelta(wiz, dru), aaPlanDelta(noQe(wiz), noQe(dru)))
  }
})

test('THE PLAN compares rows by AA, not by object: the same combo ranked twice adds and drops nothing', () => {
  // The app ranks the own board and a planned board separately (free ranks differ by class), so a row can be a new object.
  assert.deepEqual(aaPlanDelta(aaBoard(ranked(), own), aaBoard(ranked(), own)), { adds: 0, points: 0, unknown: false, drops: 0 })
})

test('A JUMP to a row the level filter or the scope hides widens just enough to show it; a shown row leaves both alone', () => {
  const board = aaBoard(ranked(), own)
  const shows = (b: AaBoardRow, brd: readonly AaBoardRow[], classes: readonly ClassAbbr[], v: { scope: 'usable' | 'all'; maxLevel: number | null }): boolean =>
    aaTabGroups(brd, b.r.row.section, classes, { ...v, query: '' }).some((g) => g.rows.some((x) => x.r.row === b.r.row && x.r.key === b.r.key))
  // 'Up to level' 20, then a usable rank-1-at-50 row from the Spend card.
  const late = board.find((b) => b.usable && b.r.row.section !== 'special' && (aaStartLevel(b) ?? 0) > 20)
  assert.ok(late)
  const v1 = aaJumpView(board, late, OWN, { scope: 'usable', maxLevel: 20 })
  assert.deepEqual(v1, { scope: 'usable', maxLevel: null })
  assert.ok(shows(late, board, OWN, v1))
  // A row the filter keeps: nothing changes.
  const early = board.find((b) => b.usable && b.r.row.section === 'general' && aaStartLevel(b) === 1)
  assert.ok(early)
  assert.deepEqual(aaJumpView(board, early, OWN, { scope: 'usable', maxLevel: 20 }), { scope: 'usable', maxLevel: 20 })
  // Planning a Cleric: the own board's Warrior row (the Can't tell card) is 'other' there, so the scope opens.
  const cleric: ClassAbbr[] = ['CLR']
  const planned = aaBoard(ranked({}, cleric), { classes: cleric, own: false })
  const war = board.find((b) => b.usable && b.r.row.section === 'class' && b.r.row.class === 'Warrior' && (aaStartLevel(b) ?? 99) <= 20)
  assert.ok(war)
  const v2 = aaJumpView(planned, war, cleric, { scope: 'usable', maxLevel: 20 })
  assert.deepEqual(v2, { scope: 'all', maxLevel: 20 })
  assert.ok(shows(war, planned, cleric, v2))
})

test("FEAR RESISTANCE's top by combo (2026-12-01): 4 with WAR or MNK, 3 on Malkil's RNG/WIZ/MAG; a log rank 4 is kept", () => {
  const rwm: AaCombo = { classes: ['RNG', 'WIZ', 'MAG'], own: true }
  // Malkil: 3 ranks bought on RNG/WIZ/MAG, his window 3/3. The app showed 3/4 and sold rank 4 at 9.
  const malkil = find(logBoard(climb('Fear Resistance', 3), rwm), 'Fear Resistance')
  assert.deepEqual([malkil.r.rank, malkil.max, malkil.buyable, malkil.cost?.next, malkil.cost?.total], [3, 3, false, null, 12])
  // The owner's WAR/MNK/ENC (rank 4 bought there, 2026-10-06) and each of WAR and MNK alone: 4.
  for (const classes of [['WAR', 'MNK', 'ENC'], ['WAR', 'SHD', 'SHM'], ['MNK', 'WIZ', 'MAG']] as ClassAbbr[][]) {
    const b = find(logBoard(climb('Fear Resistance', 3), { classes, own: true }), 'Fear Resistance')
    assert.deepEqual([b.max, b.buyable, b.cost?.next], [4, true, 9], classes.join('/'))
  }
  // Drywrought's log rank 4 stands on any combo: never fewer than the log proves.
  const held = find(logBoard(climb('Fear Resistance', 4), rwm), 'Fear Resistance')
  assert.deepEqual([held.r.rank, held.max, held.buyable], [4, 4, false])
  // No classes known: the row's own 4.
  assert.equal(find(logBoard([], { classes: [], own: true }), 'Fear Resistance').max, 4)
})

test("MALKIL'S APP (2026-12-01): his `/alt list` prints Fear Resistance's rank 3 once; on RNG/WIZ/MAG that reads 3/3, not 3/4", () => {
  const block = { id: 12, name: 'Fear Resistance', description: 'This passive ability grants you an additional 75% chance to resist most fear spells and increases the chance of breaking fear earlier.', cost: 6 }
  const list = { ts: T, blocks: [block], zoneBefore: null }
  const rwm: ClassAbbr[] = ['RNG', 'WIZ', 'MAG']
  const b = find(aaBoard(withGranted(rankAasFrom({ spends: [], list }, {}), { level: 50, classes: rwm }), { classes: rwm, own: true }), 'Fear Resistance')
  assert.deepEqual([b.r.rank, b.r.source, b.max, b.buyable], [3, 'list', 3, false])
})
