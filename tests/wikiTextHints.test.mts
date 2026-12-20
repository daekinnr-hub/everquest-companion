// The formatting hints a wiki page's own words give (src/shared/wikiText/wikiTextHints.ts; owner, 2026-12-07:
// "pull formatting from the wiki, or at least formatting HINTS from it and use our own formatting"): speech
// with its speaker, read texts, game messages, faction lines, locs, warnings, and the top sections. Fixtures
// are real lines copied from the cached quest pages (The Torrid Corruptor page-59098, Bat Wings page-15237,
// Magician Epic Quest page-15194), held here so a wiki refresh cannot move them; whole pages come from the copies
// frozen in tests/fixtures/wiki/quests (2026-12-14) for the same reason; one property reads every cached page.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { wikiTextBlocks } from '../src/shared/wikiText/wikiTextBlocks.ts'
import { wikiTextInline } from '../src/shared/wikiText/wikiTextInline.ts'
import { cutRuns, factionLine, lineHint, locHits, runsText, wikiTextHinted, wikiTextSections, withLocs, withWarnings } from '../src/shared/wikiText/wikiTextHints.ts'
import type { WikiBlock, WikiLineHint, WikiList, WikiRun } from '../src/shared/wikiText/wikiTextTypes.ts'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const QUEST_OPTS = { skipTable: /questTopTable/i }
const hinted = (text: string): WikiBlock[] => wikiTextHinted(wikiTextBlocks(text, QUEST_OPTS))

// The Torrid Corruptor, its "Burning Soul of the Pestilent" walkthrough (lines 61-74 of the cached page).
const TORRID_PESTILENT = [
  "Find [[Lord Grimrot]] (1377, 1172) by the skeletons in [[South Karana]]. There's a living and undead version with the same name. '''The turn-in requires the living version.''' It's rumored to be a 3.2-hour spawn.",
  '',
  'Turn in the clicked version of [[Burning Soul of the Pious]] and [[Dark Reaver]] to the living version of Lord Grimrot.',
  ": Lord Grimrot says, 'You have served me well. You may yet prove useful to my master.'",
  "<div class='facblock'>",
  '* Your faction standing with [[Bloodsabers]] has been adjusted by 100.',
  '* Your faction standing with [[Guards of Qeynos]] has been adjusted by -15.',
  '* Your faction standing with [[Opal Darkbriar]] has been adjusted by 10.',
  '</div>',
  ':{{exp}}',
  '',
  "'''You receive a non-clickable [[Burning Soul of the Pious]]'''. ",
  '',
  'Right-click the [[Burning Soul of the Pestilent]]: ',
  '',
  ': As you stare into the fading embers within your palm, the feeling of redemption is lost upon you as you bear witness to the visage of Lord Grimrot cursing you from beyond.'
].join('\n')

const TORRID = hinted(TORRID_PESTILENT)

test('a walkthrough reads as paragraphs, speech, a faction block, game messages and a read text (The Torrid Corruptor)', () => {
  assert.deepEqual(
    TORRID.map((x) => x.k),
    ['p', 'p', 'list', 'factions', 'list', 'p', 'p', 'list']
  )
  // a plain instruction has no hint; the long indented read text is a quote
  assert.ok(TORRID[6]?.k === 'p' && TORRID[6].hint === undefined)
  const read = TORRID[7]
  assert.ok(read?.k === 'list' && read.list.items[0]?.hint?.kind === 'quote')
})

test('the loc names the NPC linked right before it and the links on its line; the bold warning is marked (The Torrid Corruptor)', () => {
  const first = TORRID[0]
  assert.ok(first?.k === 'p')
  const loc = first.runs.find((r) => r.t === 'loc')
  assert.deepEqual(loc, { t: 'loc', s: '(1377, 1172)', loc: { ns: 1377, ew: 1172 }, near: 'Lord Grimrot', around: ['Lord Grimrot', 'South Karana'] })
  assert.deepEqual(first.runs.filter((r) => r.warn === true).map((r) => r.s), ['The turn-in requires the living version.'])
})

test('speech has its speaker cut out; the faction lines are rows; {{exp}} and "You receive" are game messages (The Torrid Corruptor)', () => {
  const say = TORRID[2]
  assert.ok(say?.k === 'list')
  const hint = say.list.items[0]?.hint
  assert.ok(hint?.kind === 'say')
  assert.equal(runsText(hint.speaker), 'Lord Grimrot')
  assert.equal(hint.verb, 'says')
  assert.equal(runsText(say.list.items[0]?.runs ?? []), "'You have served me well. You may yet prove useful to my master.'")
  assert.deepEqual(TORRID[3], {
    k: 'factions',
    rows: [
      { faction: 'Bloodsabers', page: 'Bloodsabers', delta: 100, up: true },
      { faction: 'Guards of Qeynos', page: 'Guards of Qeynos', delta: -15, up: false },
      { faction: 'Opal Darkbriar', page: 'Opal Darkbriar', delta: 10, up: true }
    ]
  })
  const exp = TORRID[4]
  assert.ok(exp?.k === 'list' && exp.list.items[0]?.hint?.kind === 'game')
  assert.ok(TORRID[5]?.k === 'p' && TORRID[5].hint?.kind === 'game')
})

test('speech: NPCs, the player, and lines that only look like it (Bat Wings, the Magician epic)', () => {
  const line = (s: string, indent = false) => lineHint(wikiTextInline(s), indent)
  const npc = line("Niola Impholder says, 'Ah yes. These are exactly what I need. Thank you very much.'")
  assert.ok(npc.hint?.kind === 'say')
  assert.equal(runsText(npc.hint.speaker), 'Niola Impholder')
  const you = line("You say, 'Hail, Niola Impholder'")
  assert.ok(you.hint?.kind === 'say')
  assert.equal(runsText(you.hint.speaker), 'You')
  assert.equal(you.hint.verb, 'say')
  // a backquoted name, and a link as the speaker (kept a link)
  const magi = line("Magi P`Tasa shouts, 'You dare!'")
  assert.ok(magi.hint?.kind === 'say' && runsText(magi.hint.speaker) === 'Magi P`Tasa')
  const linked = line("[[Rykas]] says, 'Greetings, Sarion.'")
  assert.ok(linked.hint?.kind === 'say')
  assert.deepEqual(linked.hint.speaker, [{ t: 'link', s: 'Rykas', page: 'Rykas' }])
  // no quote after the verb, or a sentence that only uses the word: not speech
  assert.equal(line('He says nothing more until you hand him the soul.').hint, undefined)
  assert.equal(line('Rykas says the orb is in the lake.').hint, undefined)
  // a short indent is a plain indent, a long one a read text
  assert.equal(line('(If Master of Elements is not spawned, hail him.)', true).hint, undefined)
  assert.equal(line('As you stare into the fading embers within your palm, you are haunted by the visage of Brother Hayle.', true).hint?.kind, 'quote')
})

test('game messages: experience, a reward received, an item given; an instruction is not one', () => {
  const kind = (s: string) => lineHint(wikiTextInline(s), false).hint?.kind
  assert.equal(kind("''You gain experience!!''"), 'game')
  assert.equal(kind('You gain party experience!!'), 'game')
  assert.equal(kind("'''You receive the [[Torrid Corruptor]].'''"), 'game')
  assert.equal(kind('You have been given a Burning Soul of the Pious.'), 'game')
  assert.equal(kind('You will then receive a Token of Mastery from Rykas.'), undefined)
  assert.equal(kind('Your best bet is the newbie yard.'), undefined)
})

test('faction lines: adjusted by a number, or only which way', () => {
  const f = (s: string) => factionLine(wikiTextInline(s))
  assert.deepEqual(f('Your faction standing with [[The Dead]] has been adjusted by -1.'), { faction: 'The Dead', page: 'The Dead', delta: -1, up: false })
  assert.deepEqual(f('Your faction standing with Kerra Isle got worse.'), { faction: 'Kerra Isle', up: false })
  assert.deepEqual(f('Your faction standing with Kerra Isle could not possibly get any better.'), { faction: 'Kerra Isle', up: true })
  assert.equal(f('You can gain Heretics faction by killing Kobolds in The Warrens.'), undefined)
  // as pages also write it (2026-12-08): no "standing", "standings", "gotten", "gets" (Blood Ink, Azraxs' Legacy)
  assert.deepEqual(f('Your faction with [[Legion of Cabilis]] gets better.'), { faction: 'Legion of Cabilis', page: 'Legion of Cabilis', up: true })
  assert.deepEqual(f('Your faction with Kaladim Citizens has gotten worse.'), { faction: 'Kaladim Citizens', up: false })
  assert.deepEqual(f('Your faction standings with Heretics got better.'), { faction: 'Heretics', up: true })
  assert.deepEqual(f('Your faction with Storm Guard has been adjusted by 5.'), { faction: 'Storm Guard', delta: 5, up: true })
  assert.equal(f('Your faction should now be back to where it started.'), undefined)
  // Blood Ink's walkthrough list of them is a faction block, not lines of steps
  const blood = hinted(readFileSync(join(ROOT, 'tests/fixtures/wiki/quests/page-15381.wikitext'), 'utf8'))
  assert.ok(blood.some((b) => b.k === 'factions' && b.rows.some((r) => r.faction === 'Legion of Cabilis')))
  // a list with any other line in it stays a list
  const mixed = hinted(['* Your faction standing with [[Heretics]] has been adjusted by 100.', '* Then go see Luxio.'].join('\n'))
  assert.equal(mixed[0]?.k, 'list')
  // a paragraph line after a faction list joins it (Bat Wings writes them as a list, some pages as lines)
  const joined = hinted(['* Your faction standing with [[A]] has been adjusted by 5.', '', 'Your faction standing with [[B]] has been adjusted by -5.'].join('\n'))
  assert.deepEqual(joined, [{ k: 'factions', rows: [{ faction: 'A', page: 'A', delta: 5, up: true }, { faction: 'B', page: 'B', delta: -5, up: false }] }])
})

test('locs: bracketed pairs and triples, signed and decimal, and the numbers after "located at"; never a bare pair', () => {
  assert.deepEqual(
    locHits('Go to Jotayi Ibupran (726, 856, -54) in the guild').map((h) => h.loc),
    [{ ns: 726, ew: 856, z: -54 }]
  )
  assert.deepEqual(
    locHits('Go to Rykas (+967.70, -665.27).').map((h) => h.loc),
    [{ ns: 967.7, ew: -665.27 }]
  )
  const said = 'Niola Impholder is located at 795, -599, 3 in the Felwithe Magician\'s Guild.'
  const hit = locHits(said)
  assert.equal(hit.length, 1)
  assert.equal(said.slice(hit[0]?.at, hit[0]?.end), '795, -599, 3')
  assert.deepEqual(locHits('Give 4, 5 or 6 of them (#6 on the map), (2 or 3)'), [])
  // split out of a run, keeping its marks, the link before it named
  const runs = withLocs(wikiTextInline("''[[Niola Impholder]] is located at 795, -599, 3 in the guild.''"))
  assert.deepEqual(
    runs.map((r) => [r.t, r.s, r.i ?? false]),
    [['link', 'Niola Impholder', true], ['text', ' is located at ', true], ['loc', '795, -599, 3', true], ['text', ' in the guild.', true]]
  )
})

test('warnings: bold words that warn or shout; bold standings and item names stay plain bold', () => {
  const warned = (s: string): string[] => withWarnings(wikiTextInline(s)).filter((r) => r.warn === true).map((r) => r.s)
  assert.deepEqual(warned('Find [[Lord Grimrot]] in [[Southern Karana]] - <b>MUST BE THE LIVING VERSION!</b>'), ['MUST BE THE LIVING VERSION!'])
  assert.deepEqual(warned('Give him 500pp - <b>be quick, he will eventually despawn</b>.'), ['be quick, he will eventually despawn'])
  assert.deepEqual(warned('Get [[Bloodsabers]] faction <b>Kindly</b> or higher'), [])
  assert.deepEqual(warned("Loot [[Pestilence Scythe]] - <b>the one with charges</b>"), [])
  // a bold stretch through a link warns as one
  assert.deepEqual(warned("'''You must give [[Inte Akera]] the soul ALONE'''"), ['You must give ', 'Inte Akera', ' the soul ALONE'])
})

test('cutRuns cuts plain text only; a link stays whole on the side it starts', () => {
  const runs: WikiRun[] = [{ t: 'text', s: 'ab' }, { t: 'link', s: 'cd', page: 'Cd' }, { t: 'text', s: 'ef' }]
  assert.deepEqual(cutRuns(runs, 1), [[{ t: 'text', s: 'a' }], [{ t: 'text', s: 'b' }, { t: 'link', s: 'cd', page: 'Cd' }, { t: 'text', s: 'ef' }]])
  assert.deepEqual(cutRuns(runs, 3)[0].map((r) => r.s), ['ab', 'cd'])
})

test('sections: the page cut at its top headings, a lead before the first kept apart (Bat Wings, the Magician epic)', () => {
  const bat = wikiTextSections(hinted(readFileSync(join(ROOT, 'tests/fixtures/wiki/quests/page-15237.wikitext'), 'utf8')))
  assert.deepEqual(bat.map((s) => s.title), ['', 'Reward', 'Walkthrough'])
  assert.equal(bat[0]?.head, undefined)
  const mage = wikiTextSections(hinted(readFileSync(join(ROOT, 'tests/fixtures/wiki/quests/page-15194.wikitext'), 'utf8')))
  assert.ok(mage.some((s) => s.title === 'Checklist'))
  // the Checklist's own sub-headings stay inside it
  const check = mage.find((s) => s.title === 'Checklist')
  assert.ok(check !== undefined && check.blocks.some((b) => b.k === 'h' && runsText(b.runs) === 'Words of Mastery'))
  // a page with no heading is one section with no head
  assert.deepEqual(wikiTextSections([{ k: 'p', runs: [{ t: 'text', s: 'x' }] }]).map((s) => s.title), [''])
})

interface Tally {
  says: number
  factions: number
  locs: number
}

const listWords = (l: WikiList): string => l.items.map((it) => runsText(it.runs) + it.sub.map(listWords).join('')).join('')
const plainWords = (bs: readonly WikiBlock[]): string => bs.map((b) => (b.k === 'p' || b.k === 'h' ? runsText(b.runs) : b.k === 'list' ? listWords(b.list) : '')).join('|')
const lineRows = (b: WikiBlock): readonly { runs: WikiRun[]; hint?: WikiLineHint }[] => (b.k === 'p' ? [b] : b.k === 'list' ? b.list.items : [])

/** One line's checks: a speaker and words for speech, numbers for a loc. */
function checkLine(f: string, it: { runs: WikiRun[]; hint?: WikiLineHint }, t: Tally): void {
  if (it.hint?.kind === 'say') {
    t.says++
    assert.notEqual(runsText(it.hint.speaker).trim(), '', f)
    assert.notEqual(runsText(it.runs).trim(), '', f)
  }
  for (const r of it.runs.filter((x) => x.t === 'loc')) {
    t.locs++
    assert.ok(Number.isFinite(r.loc?.ns) && Number.isFinite(r.loc?.ew), `${f}: ${r.s}`)
  }
}

function checkPage(f: string, text: string, t: Tally): void {
  const before = wikiTextBlocks(text, QUEST_OPTS)
  const after = wikiTextHinted(before)
  for (const b of after) {
    if (b.k === 'factions') t.factions += b.rows.length
    if (b.k === 'factions') for (const r of b.rows) assert.ok(r.faction !== '' && (r.delta === undefined || Number.isFinite(r.delta)), `${f}: ${JSON.stringify(r)}`)
    for (const it of lineRows(b)) checkLine(f, it, t)
  }
  // a page with no faction line and no speech reads word for word as before (a loc or a warning keeps its words)
  const changed = after.some((b) => b.k === 'factions' || JSON.stringify(b).includes('"kind":"say"'))
  if (!changed) assert.equal(plainWords(after), plainWords(before), f)
}

test('every cached quest page takes the hints: speakers named, faction rows whole, locs numeric, the words unchanged', () => {
  const dir = join(ROOT, 'scripts/sources/cache/quests')
  const pages = readdirSync(dir).filter((f) => f.endsWith('.wikitext'))
  assert.ok(pages.length > 0)
  const t: Tally = { says: 0, factions: 0, locs: 0 }
  for (const f of pages) checkPage(f, readFileSync(join(dir, f), 'utf8'), t)
  // a floor (measured 2026-12-07 over the cache), so a reader that silently stops matching fails here
  assert.ok(t.says > 1000, `says ${String(t.says)}`)
  assert.ok(t.factions > 1000, `faction rows ${String(t.factions)}`)
  assert.ok(t.locs > 100, `locs ${String(t.locs)}`)
})
