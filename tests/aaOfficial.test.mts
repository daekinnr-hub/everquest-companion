// The game's corrections over the wiki's AA table (src/shared/aaOfficial.ts): Daybreak's notes and
// the game's AA window win; the generated table stays the wiki cache's mirror.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { AA_CORRECTIONS, AA_ROWS, aaFactSources, aaMarks, applyAaCorrections, type AaRow } from '../src/shared/aaOfficial'
import { aaKey, aaPointsSpent, aaRankCosts, aaRankOf, rankAas } from '../src/shared/aaRanks'
import { aaGrantedRank, aaRequirements } from '../src/shared/aaGranted'
import { aaActivation } from '../src/shared/aaLinks'
import { aaEffect } from '../src/shared/aaEffects'
import { AA_TABLE, type AaTableRow } from '../src/shared/aaTable.generated'
import type { AASpendEvent } from '../src/shared/types'

const T = Date.parse('2026-11-12T18:00:00')
const spend = (ability: string, rank?: number, cost = 1): AASpendEvent =>
  rank === undefined ? { ts: T, ability, cost } : { ts: T + rank, ability: `${ability} ${String(rank)}`, cost, rank }
const row = (name: string, cls?: string): AaRow => {
  const hit = AA_ROWS.find((r) => r.name === name && (cls === undefined || r.class === cls))
  assert.ok(hit, name)
  return hit
}
const fields = (r: AaRow): string[] => (r.marks ?? []).map((m) => m.field)

test('the generated table is untouched: the wiki cache still says what it said', () => {
  // Invariants, not the page's numbers (revs 205653, 207093 and 215559 took up corrections): no page row carries
  // a mark, every page row a correction raised or cut keeps the page's count, and an added row is not on the page.
  assert.ok(AA_TABLE.every((r) => !('marks' in r)))
  const raised = AA_ROWS.filter((r) => aaMarks(r, 'ranks').length > 0 && aaMarks(r, 'row').length === 0)
  assert.ok(raised.length > 0)
  for (const r of raised) {
    const page = AA_TABLE.find((p) => p.name === r.name && p.class === r.class)
    assert.ok(page !== undefined && page.ranks !== r.ranks, r.name)
  }
  const added = AA_ROWS.filter((r) => aaMarks(r, 'row').length > 0)
  assert.ok(added.length > 0)
  for (const r of added) assert.ok(!AA_TABLE.some((p) => p.section === r.section && p.class === r.class && p.name === r.name), r.name)
})

test('Strike As One: the Beastlord row, cost 6, in the class table in name order (the page states it since rev 215559)', () => {
  const r = row('Strike As One', 'Beastlord')
  assert.deepEqual([r.section, r.ranks, r.cost, r.marks], ['class', 1, '6', undefined], "the game's row, now the page's: no mark")
  assert.equal(r.text, "This passive ability grants the Beastlord a chance on hit to increase their Warder's chance to flurry by 30% for 12 seconds. Requirements: Level 35.")
  const beast = AA_ROWS.filter((x) => x.class === 'Beastlord').map((x) => x.name)
  assert.deepEqual(beast.slice(-3), ['Playing Possum', 'Strike As One', 'Unbound Ferocity'])
  assert.equal(AA_ROWS.filter((x) => x.name === 'Strike As One').length, 1, 'no second row')
})

test('Rampage: 4 ranks at 5/4/5/?, rank 2 at level 40, the window\'s rank sentences (the page states them all since rev 215559)', () => {
  const r = row('Rampage')
  const page = AA_TABLE.find((x) => x.name === 'Rampage')
  // The window's rank 2 price and rank sentences, corrections until 2026-12-18, are the page's now.
  assert.deepEqual([page?.ranks, page?.cost], [4, '5/4/5/?'])
  assert.match(page?.text ?? '', /Rank 2 Available at level 40 to Warriors and Berserkers\./)
  assert.deepEqual([r.ranks, r.cost, r.marks], [4, '5/4/5/?', undefined])
  assert.match(r.text, /Rank 2: two primary slot combat rounds, refresh 0:09:00\. Rank 3: Level 50, refresh 0:08:30\. Rank 4: Level 55, refresh 0:08:00\. Requirements: Level 30\./)
  assert.deepEqual(aaRequirements(r)?.levels, [30], 'the rank sentences are not the Requirements')
  assert.equal(aaPointsSpent(rankAas([spend('Rampage'), spend('Rampage', 2, 4)], {})).unknown, 0, 'rank 2 is priced')
})

test('Valiant and Abyssal Steed: removed, out of the points and the pickers; a log rank still shows', () => {
  for (const [name, cls] of [['Valiant Steed', 'Paladin'], ['Abyssal Steed', 'Shadow Knight']]) {
    assert.equal(row(name, cls).removed, '2026-09-01')
  }
  const picked = rankAas([], { 'Valiant Steed': 1 })
  assert.equal(aaRankOf(picked, 'Valiant Steed'), 0, 'a pick is not taken')
  const logged = rankAas([spend('Valiant Steed', undefined, 9), spend('Holy Steed', undefined, 5)], {})
  const steed = logged.find((r) => r.key === 'Valiant Steed')
  assert.deepEqual([steed?.rank, steed?.source], [1, 'log'], 'the log wins')
  const paladin = logged.filter((r) => r.row.class === 'Paladin')
  assert.equal(aaPointsSpent(paladin).points, 5, 'Holy Steed only: the 9 were refunded')
})

test('Unbound Strikethrough: the page names it as the notes do (rev 205653), so the log matches it exactly, not as a near name', () => {
  const r = row('Unbound Strikethrough', 'Ranger')
  assert.ok(!fields(r).includes('name'), 'the page caught up: no rename')
  assert.ok(!AA_ROWS.some((x) => x.name === 'Unbounded Strikethrough'))
  const ranked = rankAas([spend('Unbound Strikethrough'), spend('Unbound Strikethrough', 2)], {})
  const hit = ranked.find((x) => x.key === 'Unbound Strikethrough')
  assert.deepEqual([hit?.rank, hit?.wikiName, hit?.unlisted], [2, null, false])
  assert.equal(ranked.filter((x) => x.unlisted).length, 0)
})

test('Quick Buff: the four rules of Daybreak\'s notes, before Requirements (the page states them since rev 215559)', () => {
  const r = row('Quick Buff')
  assert.match(r.text, /left\. It cannot be used in combat\. It turns off any invocation and restores it after\. It does not cast lull or pacify spells\. Its timer resets on death\. Requirements: Level 1\.$/)
  assert.equal(aaMarks(r, 'text').length, 0, 'the page says it: no mark')
  // The rule still adds a missing note before Requirements, one mark each, when a page lacks it.
  const bare: AaTableRow[] = [{ section: 'general', name: 'Quick Buff', ranks: 1, cost: '5', text: 'x. Requirements: Level 1.' }]
  const note = { name: 'Quick Buff', source: { by: 'notes' as const, date: '2026-09-15', where: 'https://x' }, tip: 't', append: 'Its timer resets on death.', onPage: /death/i }
  const fixed = applyAaCorrections(bare, [note])[0]
  assert.deepEqual([fixed.text, fields(fixed)], ['x. Its timer resets on death. Requirements: Level 1.', ['text']])
})

test("Point Blank Fire names its classes; Pottery Mastery keeps the wiki's three ranks", () => {
  assert.match(row('Point Blank Fire').text, /Rangers, Rogues, Monks and Berserkers get it automatically\. Requirements: Level 1$/)
  const pot = row('Pottery Mastery')
  assert.deepEqual([pot.ranks, pot.cost], [3, '2/4/6'], 'the game window shows 3/3')
})

test('race rows take the game name; Drakkin is added; Race 18 (a placeholder) stays off the tab', () => {
  assert.ok(AA_ROWS.some((r) => r.name === 'Race Reincarnation: Half Elf'))
  assert.ok(!AA_ROWS.some((r) => r.name === 'Class Reincarnation: Half Elf'))
  assert.ok(AA_ROWS.some((r) => r.name === 'Class Reincarnation: Monk'), 'a class row keeps its name')
  const drakkin = row('Race Reincarnation: Drakkin')
  assert.deepEqual([drakkin.section, drakkin.ranks, drakkin.values], ['special', 3, ['?', '?', '?']])
  assert.equal(aaKey(drakkin), 'Race Reincarnation: Drakkin')
  assert.ok(!AA_ROWS.some((r) => r.name.endsWith('Race 18')))
  assert.equal(aaRankOf(rankAas([], {}, ['Human', 'Human']), 'Race Reincarnation: Human'), 2, 'the cap still reads it')
})

test("Half Dark Elf: the game's /alt list (2026-11-29, #26148) confirms the wiki's row, already named as the game names it", () => {
  assert.ok(AA_TABLE.some((x) => x.name === 'Race Reincarnation: Half Dark Elf'), 'the wiki took the game name on 2026-12-03')
  const r = row('Race Reincarnation: Half Dark Elf')
  assert.equal(r.text, 'This passive ability will increase the range of your tracking and map awareness by 10%.')
  assert.deepEqual([r.section, r.ranks, r.marks], ['special', 3, undefined], 'the rename changes nothing now; no second row is added')
  assert.equal(AA_ROWS.filter((x) => x.name.endsWith('Half Dark Elf')).length, 1)
  const c = AA_CORRECTIONS.find((x) => x.name === 'Race Reincarnation: Half Dark Elf' && x.confirms === true)
  assert.deepEqual([c?.confirms, c?.source.date], [true, '2026-11-29'])
  assert.ok(aaFactSources(r).some((f) => f.field === 'text' && f.by === 'game' && f.tip.includes('#26148')), "the /alt list backs the row's words")
})

test('a race row the page still spells Class Reincarnation (as until 2026-12-03) takes the game name', () => {
  const old: AaTableRow[] = [
    { section: 'special', name: 'Class Reincarnation: Half Elf', ranks: 3, cost: '', values: ['3', '6', '9'], text: 'This passive ability increases your base stat caps and all resists by 3.' },
    { section: 'special', name: 'Class Reincarnation: Monk', ranks: 3, cost: '', values: ['1', '2', '3'], text: 'x', hk: 'Y: z' }
  ]
  const rows = applyAaCorrections(old)
  const half = rows.find((r) => r.name === 'Race Reincarnation: Half Elf')
  assert.ok(half, 'renamed')
  assert.deepEqual([fields(half), half.values, half.hk], [['name'], ['3', '6', '9'], undefined], 'only the name changes; no hotkey')
  assert.equal(aaKey(old[0]), 'Race Reincarnation: Half Elf')
  assert.ok(rows.some((r) => r.name === 'Class Reincarnation: Monk'), 'a class row keeps its name')
  assert.ok(!rows.some((r) => r.name === 'Class Reincarnation: Half Elf'))
  assert.ok(aaFactSources(half).some((f) => f.field === 'text' && f.by === 'client'), "the client files still back the race line's words")
})

test("Turn Summoned (Malkil, 2026-12-01): one rank at cost 3; the wiki's rank 2 needs level 59, past the cap", () => {
  assert.deepEqual([AA_TABLE.find((r) => r.name === 'Turn Summoned')?.ranks, AA_TABLE.find((r) => r.name === 'Turn Summoned')?.cost], [3, '3/6/?'], 'the wiki cache is untouched')
  const r = row('Turn Summoned', 'Magician')
  assert.deepEqual([r.ranks, r.cost, fields(r)], [1, '3', ['ranks', 'cost']], 'its timer, 112, is the page\'s since rev 215559 (the test below)')
  assert.equal(aaMarks(r, 'ranks')[0].date, '2026-12-01')
  assert.match(aaMarks(r, 'ranks')[0].tip, /level 59/)
  // A rank-1 holder is maxed: 3 points, nothing left to buy.
  assert.deepEqual(aaPointsSpent(rankAas([spend('Turn Summoned', undefined, 3)], {})).unknown, 0)
  assert.equal(rankAas([spend('Turn Summoned', undefined, 3)], {}).find((x) => x.key === 'Turn Summoned')?.max, 1)
  // Its level reads again: the rank-2 sentence is about a rank the row no longer has.
  assert.deepEqual(aaRequirements(r)?.levels, [45])
  assert.equal(aaRequirements({ ...r, ranks: 3 }), null, 'with three ranks the sentence still cannot be placed')
})

test('a rank cut applies only while the page counts more; a raise never cuts', () => {
  const c = { name: 'X', source: { by: 'game' as const, date: '2026-12-01', where: 'w' }, tip: 't', maxRanks: 1 }
  const three: AaTableRow = { section: 'general', name: 'X', ranks: 3, cost: '3/6/?', text: 'x' }
  assert.equal(applyAaCorrections([three], [c])[0].ranks, 1)
  assert.deepEqual(applyAaCorrections([{ ...three, ranks: 1 }], [c])[0], { ...three, ranks: 1 }, 'the wiki caught up')
  const special: AaTableRow = { section: 'special', name: 'X', ranks: 3, cost: '', values: ['1', '2', '3'], text: 'x' }
  assert.deepEqual(applyAaCorrections([special], [c])[0].values, ['1'])
  assert.equal(applyAaCorrections([three], [{ ...c, maxRanks: undefined, ranks: 2 }])[0].ranks, 3, 'ranks only raises')
})

test("Fear Resistance keeps 4 ranks in the table; both windows back its ranks (4/4 WAR/MNK, 3/3 RNG/WIZ/MAG)", () => {
  const r = row('Fear Resistance')
  assert.deepEqual([r.ranks, r.cost, r.marks], [4, '2/4/6/9', undefined])
  const ranks = aaFactSources(r).filter((f) => f.field === 'ranks' && f.by === 'game')
  assert.equal(ranks.length, 2)
  assert.ok(ranks.some((f) => f.tip.includes('3/3')) && ranks.some((f) => f.tip.includes('4/4')))
})

test('a correction the page already holds changes nothing (the wiki caught up)', () => {
  const table: AaTableRow[] = [{ section: 'archetype', name: 'Rampage', ranks: 4, cost: '5/4/5/6', text: 'x. Rank 2: Level 40. Rank 3: Level 50. Requirements: Level 30.' }]
  assert.deepEqual(applyAaCorrections(table).find((r) => r.name === 'Rampage'), table[0])
})

test('each correction names its source and date; each tooltip is one sentence of 7-15 words', () => {
  for (const c of AA_CORRECTIONS) {
    assert.match(c.source.date, /^2026-\d\d-\d\d$/, c.name)
    assert.ok(c.source.by !== 'notes' || c.source.where.startsWith('https://'), c.name)
    const words = c.tip.split(/\s+/).length
    assert.ok(words >= 7 && words <= 15, `${c.name}: ${String(words)} words`)
  }
})

test("class reincarnation rows: the game's hotkey note (refresh 2:00, shared timer 90); race rows none", () => {
  const war = row('Class Reincarnation: Warrior')
  assert.equal(war.hk, 'Thrash: 4 primary-hand combat rounds on everything within 40 ft. Refresh 2:00, shared timer 90; rank 3 keeps its passive.')
  assert.deepEqual(fields(war), ['hk'])
  assert.equal(row('Race Reincarnation: Half Elf').hk?.includes('2:00') ?? false, false)
})

const tags = (r: AaRow): string[] => aaFactSources(r).map((f) => `${f.field}:${f.by}`)

test('class reincarnation lines (2026-11-29): 3 ranks each; the wiki, the client files and the game each tagged', () => {
  const lines = AA_ROWS.filter((r) => r.section === 'special' && r.name.startsWith('Class Reincarnation: '))
  assert.equal(lines.length, 16)
  for (const r of lines) {
    assert.equal(r.ranks, 3, r.name)
    assert.ok(r.hk !== undefined && /^[^:]+: /.test(r.hk), r.name)
    assert.deepEqual(tags(r), ['text:wiki', 'hk:wiki', 'hk:client', 'text:client', 'ranks:game'], r.name)
  }
})

test('race reincarnation lines (2026-11-29): words tagged client files, no hotkey; three seen at 3/3', () => {
  const lines = AA_ROWS.filter((r) => r.section === 'special' && r.name.startsWith('Race Reincarnation: '))
  assert.equal(lines.length, 17, 'the 16 wiki races and Drakkin; Race 18 stays off the tab')
  for (const r of lines) {
    assert.equal(r.hk, undefined, r.name)
    assert.ok(tags(r).includes('text:client'), r.name)
  }
  assert.deepEqual(tags(row('Race Reincarnation: Kerran')), ['text:wiki', 'text:client', 'ranks:game'])
  assert.deepEqual(tags(row('Race Reincarnation: Drakkin')), ['text:client'], 'no wiki text: the row is added')
})

test("Completionist: rank 3's Improved Ranger Gate as the game prints it; rank 1 and 3 values from the game", () => {
  const r = row('Reincarnation: Class Completionist')
  assert.equal(r.ranks, 3)
  assert.deepEqual(r.values, ['1', '2', '3'])
  assert.match(r.hk ?? '', /^Improved Ranger Gate: "will instantly return you to your bind point\.\.\.\. with a twist": you hit yourself for 100,000,000 points of unresistable damage and are slain\. Refresh 0:02:00, ability timer 90\.$/)
  // The page names it as the game does (#26200) since rev 215559: the rename retired, the hotkey stays the game's.
  assert.deepEqual(fields(r), ['hk'])
  assert.deepEqual(tags(r), ['text:wiki', 'hk:client', 'text:game', 'ranks:game'])
  assert.ok(!AA_ROWS.some((x) => x.name === 'Reincarnation: Completionist'))
})

test('Banestrike: four ranks, as both AA windows show (1/4 and 2/4)', () => {
  const r = row('Banestrike')
  assert.equal(r.ranks, 4)
  assert.deepEqual(tags(r), ['text:wiki', 'ranks:game', 'ranks:game'])
})

test('a plain wiki row gets only its wiki tag', () => {
  assert.deepEqual(tags(row('Adamant Will')), ['text:wiki'])
})

/** Ranks a later patch added past a 2026-12-01 window: ones no source values yet (`?`, the wiki's Kunark
 *  rank 4 on Unbound Strikethrough) or a later source's (Unbound Destruction rank 4, the 12-15 notes). */
const laterRanks = (r: AaRow): boolean => /\?/.test(`${r.cost} ${r.text}`) || (r.marks ?? []).some((m) => m.date > '2026-12-01')

test("Malkil's Class tab on RNG/WIZ/MAG (2026-12-01): every Cur/Max matches the table, each tagged with his window", () => {
  const seen: [string, string, number][] = [
    ["Companion's Fury", 'Magician', 1], ["Conjurer's Efficiency", 'Magician', 5], ['Elemental Form', 'Magician', 1], ["Hunter's Attack Power", 'Ranger', 26],
    ['Innate Called Shot', 'Ranger', 1], ['Mana Burn', 'Wizard', 1], ['Quick Evacuation', 'Wizard', 3], ['Strong Root', 'Wizard', 1],
    ['Turn Summoned', 'Magician', 1], ['Unbound Strikethrough', 'Ranger', 3], ['Weapon Mastery of the Scout', 'Ranger', 3]
  ]
  for (const [name, cls, n] of seen) {
    const r = row(name, cls)
    assert.ok(r.ranks === n || (r.ranks > n && laterRanks(r)), name)
    assert.ok(aaFactSources(r).some((f) => f.field === 'ranks' && f.by === 'game' && f.tip.includes(`${String(n)}/${String(n)}`)), name)
  }
  // Tops the page raised past his window since (rev 215559, the Kunark ranks): his 12-01 count no longer backs them.
  for (const [name, cls, n] of [['Improved Familiar', 'Wizard', 1], ['Unbound Companion', 'Magician', 3], ['Unbound Destruction', 'Wizard', 3]] as const) {
    const r = row(name, cls)
    assert.ok(r.ranks > n, name)
    assert.ok(!aaFactSources(r).some((f) => f.field === 'ranks' && f.tip.includes(`${String(n)}/${String(n)}`)), name)
  }
})

test("reuse timer groups (2026-12-01): the game's window over the wiki's Ability Timer(s); the refresh stays", () => {
  // Every timer of Malkil's window is the page's since rev 215559 (Exodus 106, Mend Companion 104, Mana Burn 115,
  // Strong Root 105, Turn Summoned 112): no mark. The rule, on a page still at the old number:
  const old: AaTableRow[] = [{ section: 'general', name: 'Exodus', ranks: 1, cost: '6', text: 'Ability Activation ID: 43 - Refresh Time: 1:12:00 - Ability Timer(s): 3. x' }]
  const timer = { name: 'Exodus', source: { by: 'game' as const, date: '2026-12-01', where: 'w' }, tip: 't', timer: 106 }
  const r = applyAaCorrections(old, [timer])[0]
  assert.deepEqual([aaActivation(r.text)?.timer, aaActivation(r.text)?.refresh, fields(r)], [106, aaActivation(old[0].text)?.refresh, ['timer']], 'the refresh is the wiki\'s')
  assert.equal(r.text.replace(/Ability Timer\(s\): \d+/, ''), old[0].text.replace(/Ability Timer\(s\): \d+/, ''), 'nothing else changes')
  assert.match(row('Turn Summoned', 'Magician').text, /^Ability Activation ID: 559 - Refresh Time: 0:05:00 - Ability Timer\(s\): 112\. /, 'his Current Rank panel')
  // The timers both windows show as the wiki has them: no mark.
  for (const name of ['Gather Party', 'Origin', 'Quick Buff', 'Mass Group Buff', 'Rampage', 'Spell Casting Subtlety', "Companion's Fury", 'Elemental Form', 'Improved Familiar', 'Purify Body', 'Dragon Force', 'Heroic Leap']) {
    assert.equal(aaMarks(row(name), 'timer').length, 0, name)
  }
  const plain: AaTableRow[] = [{ section: 'general', name: 'Exodus', ranks: 1, cost: '1', text: 'Ability Activation ID: 43 - Refresh Time: 1:12:00 - Ability Timer(s): 106. x' }]
  assert.deepEqual(applyAaCorrections(plain, [timer]).find((x) => x.name === 'Exodus'), plain[0], 'the wiki caught up: no change')
})

test("reuse timer groups the page states: the window's number, no mark (the corrections retired)", () => {
  // Innate Camouflage since rev 205653; Cannibalization, Area Taunt and War Cry since rev 207093; Malkil's five since rev 215559.
  for (const [name, cls, game] of [['Innate Camouflage', undefined, 103], ['Cannibalization', 'Shaman', 101], ['Area Taunt', 'Warrior', 100], ['War Cry', 'Warrior', 108], ['Exodus', undefined, 106], ['Mend Companion', undefined, 104], ['Mana Burn', 'Wizard', 115], ['Strong Root', 'Wizard', 105], ['Turn Summoned', 'Magician', 112]] as const) {
    assert.equal(aaActivation(row(name, cls).text)?.timer, game, name)
    assert.equal(aaMarks(row(name, cls), 'timer').length, 0, name)
  }
})

// Owner, 2026-12-16: the Unbound rows' `?`, from his own `/alt list` blocks and only those.
test("UNBOUND VALUES: the ranks the owner's lists print are filled, every other `?` stays", () => {
  const values = (name: string, cls: string): string => /\d+(?:\/[\d?]+)+/.exec(row(name, cls).text)?.[0] ?? ''
  assert.deepEqual([values('Unbound Wrath', 'Warrior'), values('Unbound Cascade', 'Shaman'), values('Unbound Alacrity', 'Monk')], ['10/20/30/40', '10/20/30/40', '3/6/10/12'])
  // Wrath, Cascade and Companion's printed values are the page's since rev 215559; Alacrity's rank 4 is still the list's.
  for (const [name, cls] of [['Unbound Wrath', 'Warrior'], ['Unbound Cascade', 'Shaman'], ['Unbound Companion', 'Magician']] as const) assert.equal(aaMarks(row(name, cls), 'text').length, 0, name)
  assert.equal(aaMarks(row('Unbound Alacrity', 'Monk'), 'text').length, 1)
  assert.equal(values('Unbound Companion', 'Magician'), '2/4/?/?')
  for (const [name, cls, want] of [['Unbound Boon', 'Cleric', '2/4/6/?'], ['Unbound Strikethrough', 'Ranger', '10/20/30/?'], ['Unbound Lethality', 'Rogue', '10/15/20/?'], ['Unbound Versatility', 'Bard', '5/10/15/?'], ['Unbound Destruction', 'Wizard', '2/4/6/?']] as const) assert.equal(values(name, cls), want, name)
  // The page states a value: it stands, nothing is marked.
  const page: AaTableRow[] = [{ section: 'class', class: 'Monk', name: 'Unbound Alacrity', ranks: 4, cost: '0', text: 'by 3/6/10/15%. Requirements: Level 12/30/50/55.' }]
  assert.deepEqual(applyAaCorrections(page).find((x) => x.name === 'Unbound Alacrity'), page[0])
})

test("KUNARK (2026-12-08): the window's tops and new rows, its prices; the page states them all since rev 215559; no value or price guessed", () => {
  // 26 raised tops and 10 new rows on 2026-12-08. Rev 205653 stated 18 tops, rev 207093 five more, rev 215559
  // (2026-12-18) the rest, every window price and every new row (each class row under its own class): no 12-08
  // raise, price or row is left. Unbound Alacrity's rank 4 is the log's grant at 55 (2026-12-09), not the page's.
  assert.deepEqual(AA_ROWS.filter((r) => (r.marks ?? []).some((m) => m.date === '2026-12-08' && m.field !== 'text')).map((r) => r.name), [])
  assert.deepEqual(AA_ROWS.filter((r) => r.class === 'Warrior/Monk/Shaman').map((r) => r.name), [], 'no unsplit row stands beside the page\'s')
  // A top the page raised: the window's price in its place, the effect lists padded with `?`.
  const aid = row('First Aid')
  assert.deepEqual([aid.ranks, aid.cost, aid.marks], [8, '1/1/1/3/6/9/12/?', undefined])
  assert.match(aid.text, /bind wound to 80\/90\/100\/100\/100\/100\/\?\/\?% /)
  const ie = row('Innate Eminence')
  assert.deepEqual([ie.ranks, ie.cost, ie.marks], [15, `3/3/3/3/3/3/3${'/?'.repeat(8)}`, undefined], 'the page states the window, no mark')
  assert.match(ie.text, /by 2\/4\/6\/8\/10(\/\?){10} points\. Requirements: Level 1\./)
  for (const [name, cls, cost] of [['Ambidexterity', undefined, '9/12'], ['Healing Boon', undefined, '3/6/9/12/?/?'], ['Quick Damage', undefined, '3/6/9/12'], ['Mastery of the Past', undefined, '2/4/6/8/?/?'], ['Mental Clarity', undefined, '2/3/4/5/6/?/?/?'], ['Double Riposte', undefined, '3/6/9/3/?/?'], ['Purify Body', 'Monk', '9/9/?/?'], ['Improved Mend', 'Monk', '3/6/9/9/?/?']] as const) {
    assert.deepEqual([row(name, cls).cost, row(name, cls).marks], [cost, undefined], name)
  }
  // Rank 4 of the Unbound rows: the page's `Rank 4 Granted at level 55 for 0 AA points.` (rev 207093) joins the
  // level list, and the log's grant at the level-55 ding agrees; the window's Cost 5 was not what it charged.
  const wrath = row('Unbound Wrath', 'Warrior')
  assert.deepEqual([wrath.ranks, wrath.cost, aaRankCosts(wrath), wrath.marks], [4, '0', [0, 0, 0, 0], undefined])
  assert.match(wrath.text, /10\/20\/30\/40%\. Requirements: Level 12\/30\/50\/55\. Rank 4 Granted at level 55 for 0 AA points\.$/)
  const alacrity = row('Unbound Alacrity', 'Monk')
  assert.deepEqual([alacrity.ranks, alacrity.cost, aaMarks(alacrity, 'ranks')[0].date], [4, '0/0/0/0', '2026-12-09'])
  assert.match(alacrity.text, /3\/6\/10\/12% .*Requirements: Level 12\/30\/50\/55\.$/)
  for (const [r, cls] of [[wrath, 'WAR'], [row('Unbound Cascade', 'Shaman'), 'SHM'], [alacrity, 'MNK'], [row('Unbound Versatility', 'Bard'), 'BRD']] as const) {
    const at = (level: number): number => aaGrantedRank(r, { level, classes: [cls] }, () => 0)
    assert.deepEqual([at(50), at(54), at(55)], [3, 3, 4], r.name)
  }
  // The new rows: the list's rank-1 text, the window's Max, rank 1's price only, its Timer as the game's number.
  const bear = row('Rabid Bear')
  assert.deepEqual([bear.section, bear.class, bear.ranks, bear.cost], ['class', 'Shaman', 4, '5/?/?/?'])
  assert.match(bear.text, /Feral Bite I deals 285 damage\. Ability Timer\(s\): 3\. Requirements: Level 51\/\?\/\?\/\?\.$/)
  assert.deepEqual([row('Virulent Paralysis').class, row('Living Shield').class, row('Technique of Master Wu').class, row('Distant Strike').class], ['Shaman', 'Warrior', 'Monk', 'Monk'])
  assert.equal(row('Distant Strike').cost, '2', 'one rank')
  assert.match(row('Distant Strike').text, / Requirements: Level 51\.$/)
  // Race Completionist (Special tab): 3 ranks, rank 1 +1% max HP, ranks 2 and 3 unknown; its Level 1 is real.
  const race = row('Reincarnation: Race Completionist')
  assert.deepEqual([race.section, race.ranks, race.values, aaEffect(race).values], ['special', 3, ['1', '?', '?'], ['+1%', '?', '?']])
  assert.match(race.text, /maximum hitpoints by 1%\. .* completing all Race Reincarnations\. Requirements: Level 1\.$/)
  // Radiant Cure's rank 1 panel: the game's activation line, so its refresh and timer read as an activated AA's.
  const cure = row('Radiant Cure')
  assert.deepEqual(aaActivation(cure.text), { refresh: '3 min', timer: 8 })
  assert.deepEqual([cure.cost, aaRequirements(cure)?.levels[0]], ['2/?/?', 51])
  // Strikethrough's ranks 1 and 2 from the window (10% at 51 for 2, 15% at 53 for 3); rank 3 unknown.
  const st = row('Strikethrough')
  assert.equal(st.cost, '2/3/?')
  assert.match(st.text, /riposte by 10\/15\/\?%\. Requirements: Level 51\/53\/\?\.$/)
  assert.deepEqual(aaRequirements(st)?.levels.slice(0, 2), [51, 53])
  const pp = row('Planar Power')
  assert.deepEqual([pp.cost, aaEffect(pp).values.slice(0, 4)], ['2/2/2/2/2', ['+5', '+10', '+15', '+20']], "the page's prices, the owner's lists' values")
  // Rank 1 at 51 (the Next Rank panel; owner, 2026-12-08), never the current-rank panel's "Level: 1"; higher ranks unknown.
  for (const name of ['Energetic Attunement', 'Planar Power', 'Innate Enlightenment', 'Radiant Cure', 'Rabid Bear', 'Virulent Paralysis', 'Living Shield', 'Technique of Master Wu', 'Distant Strike']) {
    const req = aaRequirements(row(name))
    assert.equal(req?.levels[0], 51, name)
    assert.ok(req?.levels.slice(1).every((l) => Number.isNaN(l)), name)
  }
})

test('KUNARK: a raise the wiki has caught up with changes nothing; a part-way wiki keeps its own prices; the window price stands', () => {
  // Mental Clarity: the window showed 4/8, rank 5 costing 6 (retired 2026-12-18, the page states it; the rule stays).
  const window = { name: 'Mental Clarity', source: { by: 'game' as const, date: '2026-12-08', where: 'w' }, tip: 't', ranks: 8, costAt: { rank: 5, cost: 6 } }
  const caught: AaTableRow[] = [{ section: 'archetype', name: 'Mental Clarity', ranks: 8, cost: '2/3/4/5/6/7/8/9', text: 'by 1/2/3/4/5/6/7/8. Requirements: Level 1.' }]
  assert.deepEqual(applyAaCorrections(caught, [window]).find((r) => r.name === 'Mental Clarity'), caught[0])
  const partway: AaTableRow[] = [{ section: 'archetype', name: 'Mental Clarity', ranks: 6, cost: '2/3/4/5/6/7', text: 'by 1/2/3/4/5/6. Requirements: Level 1.' }]
  const r = applyAaCorrections(partway, [window]).find((x) => x.name === 'Mental Clarity')
  assert.deepEqual([r?.ranks, r?.cost, r?.text], [8, '2/3/4/5/6/7/?/?', 'by 1/2/3/4/5/6/?/?. Requirements: Level 1.'], "the window's price is rank 5's, which the page already states")
  // The page at the window's top but with rank 5's price `?`, or another price: the window's.
  for (const cost of ['2/3/4/5/?/?/?/?', '2/3/4/5/7/?/?/?']) {
    const top = applyAaCorrections([{ ...caught[0], cost }], [window]).find((x) => x.name === 'Mental Clarity')
    assert.deepEqual([top?.ranks, top?.cost, fields(top as AaRow)], [8, '2/3/4/5/6/?/?/?', ['cost']], cost)
  }
})

test("UNBOUND DESTRUCTION (Daybreak's 2026-12-15 notes): rank 4 granted automatically, at no cost, at level 55", () => {
  const r = row('Unbound Destruction', 'Wizard')
  // The page states the notes since rev 215559 (4 ranks, `0/0/0/0`, rank 4 at 55): the correction retired.
  assert.deepEqual([r.ranks, r.cost, aaRankCosts(r), r.marks], [4, '0/0/0/0', [0, 0, 0, 0], undefined])
  assert.match(r.text, /by 2\/4\/6\/\?%\. Requirements: Level 12\/30\/50\/55\.$/, "rank 4's value unknown, its level 55")
  const at = (level: number): number => aaGrantedRank(r, { level, classes: ['WIZ'] }, () => 0)
  assert.deepEqual([at(11), at(12), at(49), at(50), at(54), at(55)], [0, 1, 2, 3, 3, 4])
  assert.equal(aaGrantedRank(r, { level: 55, classes: ['WAR'] }, () => 0), 0, 'a Wizard row')
  // The notes' rule on a page still at 3 ranks: rank 4 at no cost, level 55.
  const old: AaTableRow[] = [{ section: 'class', class: 'Wizard', name: 'Unbound Destruction', ranks: 3, cost: '0', text: 'by 2/4/6%. Requirements: Level 12/30/50.' }]
  const notes = { name: 'Unbound Destruction', class: 'Wizard', source: { by: 'notes' as const, date: '2026-12-15', where: 'https://x' }, tip: 't', ranks: 4, costAt: { rank: 4, cost: 0 }, levelAt: { rank: 4, level: 55 } }
  const raised = applyAaCorrections(old, [notes])[0]
  assert.deepEqual([raised.ranks, raised.cost, raised.text], [4, '0/0/0/0', 'by 2/4/6/?%. Requirements: Level 12/30/50/55.'])
  assert.deepEqual(applyAaCorrections([r], [notes])[0], r, 'a page that states it: the notes change nothing')
})
