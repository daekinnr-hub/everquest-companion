// shared/gapEdits.ts: a Gaps row corrected by hand (owner, 2026-10-23: "Perhaps we should be able to
// EDIT values in the gaps tab?") shows and copies the corrections, keyed as the Done marks are.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { applyEditText, editFieldGroups, fieldText, handFields, shownName, shownRow, specialWords, tidyEdit, withGapEdits, withTypedSpecial, withoutHandStated } from '../src/shared/gapEdits'
import type { GapRow } from '../src/shared/gaps'

const row = (domain: GapRow['domain'], name: string, extra: Partial<GapRow> = {}): GapRow =>
  ({ domain, name, kinds: ['killed'], count: 1, first: '', last: '', details: {}, ...extra }) as GapRow

const MOB_PAGE = [
  '{{Namedmobpage',
  '| imagefilename     = npc_a_fragile.png',
  '| name              = a fragile',
  '| race              = ',
  '| level             = 1',
  '| zone              = [[Tutorial Zone]]',
  '}}'
].join('\n')

test('an edit rides on its row by the Done key, and This is an NPC clears may be a player', () => {
  const rows = [row('mob', 'Doug', { maybePlayer: true }), row('mob', 'a fragile')]
  const out = withGapEdits(rows, { 'mob:Doug': { kind: 'mob' }, 'mob:a fragile': { name: 'a fragile pet' } })
  assert.equal(out[0]?.maybePlayer, false)
  assert.equal(shownName(out[1] as GapRow), 'a fragile pet')
  assert.equal(shownRow(out[1] as GapRow).name, 'a fragile pet')
  assert.equal(out[1]?.name === 'a fragile' && out[1]?.edit?.name, 'a fragile pet', 'the log name stays the key')
  assert.strictEqual(withGapEdits(rows, {}), rows, 'no edits: the same rows')
})

test('blank values are dropped, and an edit with nothing left is none', () => {
  assert.deepEqual(tidyEdit({ name: '  ', fields: { level: ' 3 ', race: '' } }), { fields: { level: '3' } })
  assert.equal(tidyEdit({ name: '', fields: { race: ' ' } }), null)
})

test('Copy writes a mob edit into the template, the picture renamed with it', () => {
  const r = { ...row('mob', 'a fragile'), edit: { name: 'a fragile pet', fields: { race: 'Skeleton', level: '2' } } }
  const out = applyEditText(MOB_PAGE, r)
  assert.ok(out.includes('| name              = a fragile pet'), out)
  assert.ok(out.includes('| imagefilename     = npc_a_fragile_pet.png'), out)
  assert.ok(out.includes('| race              = Skeleton'), out)
  assert.ok(out.includes('| level             = 2'), out)
  assert.ok(out.includes('| zone              = [[Tutorial Zone]]'), 'an unedited field stays')
  assert.equal(applyEditText(MOB_PAGE, row('mob', 'a fragile')), MOB_PAGE, 'no edit, no change')
})

test('Copy writes a quest edit into the top table, Start Zone being Starts In', () => {
  const page = "{| class=\"questTopTable\"\n! ''' Start Zone: '''\n| ?\n|-\n! ''' Minimum Level: '''\n| ?\n|}"
  const r = { ...row('quest', 'Doug errands'), edit: { fields: { 'Starts In': '[[Tutorial Zone]]', 'Minimum Level': '1' } } }
  const out = applyEditText(page, r)
  assert.ok(out.includes("! ''' Start Zone: '''\n| [[Tutorial Zone]]"), out)
  assert.ok(out.includes("! ''' Minimum Level: '''\n| 1"), out)
  assert.equal(out.split('\n').length, page.split('\n').length, 'lines kept, so the dialog highlights stay')
})

test('an item edit renames itemname', () => {
  const r = { ...row('item', 'Fragile Pets Skull'), edit: { name: "Fragile Pet's Skull" } }
  assert.equal(applyEditText('| itemname = Fragile Pets Skull', r), "| itemname = Fragile Pet's Skull")
})

test('a captured item row takes its edit too: the OCR read 1 Deirdre\'s Robe, the player renamed it (2026-10-24)', () => {
  // useGapsList adds the captured and pasted rows after useGapsData applied the edits, so it applies them again there.
  const captured = row('item', "1 Deirdre's Robe", { kinds: ['captured'] })
  const [out] = withGapEdits([captured], { "item:1 Deirdre's Robe": { name: "Deirdre's Robe" } })
  assert.equal(shownName(out as GapRow), "Deirdre's Robe")
  assert.equal(applyEditText("{{Itempage\n| itemname = 1 Deirdre's Robe\n}}", out as GapRow), "{{Itempage\n| itemname = Deirdre's Robe\n}}")
})

test('Not a misspelling drops the near-name guess, so the row is a page of its own, not a redirect (owner, 2026-10-24)', () => {
  const shoes = row('item', 'Pyrosilk Lined Shoes', { suggest: { name: 'Cryosilk Lined Shoes', page: 'Cryosilk Lined Shoes', distance: 2 } } as Partial<GapRow>)
  const [out] = withGapEdits([shoes], { 'item:Pyrosilk Lined Shoes': { distinct: true } })
  assert.equal(out?.suggest, undefined)
  assert.equal(out?.edit?.distinct, true)
  assert.deepEqual(tidyEdit({ distinct: true }), { distinct: true }, 'the mark alone is an edit')
  assert.equal(withGapEdits([shoes], {})[0]?.suggest?.name, 'Cryosilk Lined Shoes', 'unmarked keeps the guess')
})

test('a spell row takes a name edit: its spellname (owner, 2026-10-24)', async () => {
  const { editable } = await import('../src/shared/gapEdits')
  const r = { ...row('spell', 'Supemova'), edit: { name: 'Supernova' } }
  assert.ok(editable(r))
  assert.equal(applyEditText('| spellname = Supemova', r), '| spellname = Supernova')
})

test('an edit holds when the engine renames the row from the /con spelling to the loot spelling, an edit stored under the old case included', () => {
  const [out] = withGapEdits([row('mob', 'a gorgon')], { 'mob:A gorgon': { fields: { level: '45' } } })
  assert.deepEqual(out?.edit, { fields: { level: '45' } })
})

// Owner, 2026-12-06: "let me add things like class and race etc that we can't get from con/tag/loc/kill".
const FULL_MOB_PAGE = [
  '{{Namedmobpage',
  '',
  '| imagefilename     = npc_Verogone_Wayfinder.png',
  '',
  '| name              = Verogone Wayfinder',
  '| race              = ',
  '| class             = ',
  '| level             = 12',
  '| agro_radius       = ',
  '| run_speed         = ',
  '',
  '| AC                = ',
  '| HP                = ~297 (estimate from 5 kills)',
  '| HP_regen          = ',
  '| mana_regen        = ',
  '',
  '| attacks_per_round = ',
  '| attack_speed      = ',
  '| damage_per_hit    = ',
  '| special           = ',
  '}}'
].join('\n')

test('the hand-stated NPC fields reach the page in the wiki layout: class and a playable race linked, the rest as typed', () => {
  const fields = { race: 'Dark Elf', class: 'Shadow Knight', agro_radius: '55', run_speed: '1.25', AC: '214', HP_regen: '1', mana_regen: '0', attack_speed: '100%', special: 'See Invis, Summon' }
  const out = applyEditText(FULL_MOB_PAGE, { ...row('mob', 'Verogone Wayfinder'), edit: { fields } })
  for (const line of [
    '| race              = [[Dark Elf]]',
    '| class             = [[Shadow Knight]]',
    '| agro_radius       = 55',
    '| run_speed         = 1.25',
    '| AC                = 214',
    '| HP_regen          = 1',
    '| mana_regen        = 0',
    '| attack_speed      = 100%',
    '| special           = See Invis, Summon',
    '| HP                = ~297 (estimate from 5 kills)',
    '| level             = 12'
  ]) {
    assert.ok(out.includes(line), `${line}\n${out}`)
  }
  assert.equal(out.split('\n').length, FULL_MOB_PAGE.split('\n').length, 'the layout keeps its lines')
})

test('fieldText: a guildmaster class, a race the wiki writes plain, a value already linked', () => {
  assert.equal(fieldText('class', 'GM Cleric'), 'GM [[Cleric]]')
  assert.equal(fieldText('class', 'Cleric GM'), 'GM [[Cleric]]')
  assert.equal(fieldText('class', 'Merchant'), '[[Merchant]]')
  assert.equal(fieldText('race', 'Qeynos Citizen'), 'Qeynos Citizen')
  assert.equal(fieldText('race', 'human'), '[[human]]')
  assert.equal(fieldText('race', "[[Dark Elf|Teir'Dal]]"), "[[Dark Elf|Teir'Dal]]")
  assert.equal(fieldText('special', 'Summon'), 'Summon')
})

test('the Edit form asks the fields the log cannot give first, the log-filled ones after', () => {
  const { own, fromLog } = editFieldGroups('mob')
  assert.deepEqual(own.map((f) => f.key).slice(0, 2), ['race', 'class'])
  assert.deepEqual(fromLog.map((f) => f.key), ['level', 'zone', 'location'])
  assert.ok(!own.some((f) => ['HP', 'damage_per_hit', 'attacks_per_round', 'known_loot', 'factions'].includes(f.key)), 'what the kills give stays theirs')
})

test('the details list what the player typed, and Still needed drops a field typed by hand', () => {
  const r = { ...row('mob', 'Verogone Wayfinder'), edit: { fields: { class: 'Warrior', race: 'Human', location: '(10, 20)' } } }
  assert.deepEqual(
    handFields(r).map((f) => `${f.label} ${f.value}`),
    ['Race Human', 'Class Warrior', 'Location (10, 20)']
  )
  assert.deepEqual(withoutHandStated(r, ['location (/loc beside a hail or /con)', 'factions (a kill of your own)']), ['factions (a kill of your own)'])
  assert.deepEqual(withoutHandStated(row('mob', 'x'), ['level (/con)']), ['level (/con)'])
})

test('Special: words typed but not committed with Enter are kept on leaving the box, split on commas (review of 0.1.66)', () => {
  assert.deepEqual(specialWords(' See Invis, ,Summon '), ['See Invis', 'Summon'])
  assert.equal(withTypedSpecial('', 'See Invis, Summon'), 'See Invis, Summon')
  assert.equal(withTypedSpecial('Enrage', 'Summon'), 'Enrage, Summon')
  // a word already there is left once
  assert.equal(withTypedSpecial('Enrage, Summon', 'summon, Rampage'), 'Enrage, Summon, Rampage')
  assert.equal(withTypedSpecial('Enrage', '  '), 'Enrage')
})
