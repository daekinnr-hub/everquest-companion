// Spawn facts off a mob page (scripts/sources/mobSpawnFacts.ts) and the spawn line drawn from them
// (src/shared/mobSpawnNote.ts). Owner, 2026-12-08, about Brother Balatin: "why doesn't our info say
// there is a Placeholder?" Fixtures are the cached pages' own words, trimmed.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { despawnOf, placeholdersOf, spawnFacts } from '../scripts/sources/mobSpawnFacts'
import { parseMobPage } from '../scripts/sources/mobPage'
import { mobSpawnNote, mobSpawnNoteText } from '../src/shared/mobSpawnNote'

const BALATIN = `{{EpicQuests Era}}
{{Namedmobpage
| name              = Brother Balatin
| class             = [[Monk]]
| level             = 28
| zone              = [[Dreadlands]]
| location          = 10% @ (973, 9055)
| respawn_time      = 6:40
| description = Brother Balatin is a uncommon spawn at the 'undead city' in the Dreadlands. Its placeholder is a [[plaguebone skeleton]]. He will despawn after exactly 10 minutes if not aggroed, kite if necessary.

| related_quests =
* [[The Lost Circle]]
}}`

const page = (description: string, extra = ''): string => `{{Namedmobpage\n| name = x\n| level = 10\n${extra}| description = ${description}\n}}`

test('Brother Balatin: placeholder, respawn and despawn ride on the record beside its 10% point', () => {
  const m = parseMobPage('Brother Balatin', BALATIN)
  assert.deepEqual(m?.loc, [{ ns: 973, ew: 9055, pct: 10 }])
  assert.deepEqual(m?.placeholders, ['plaguebone skeleton'])
  assert.equal(m?.respawn, '6:40')
  assert.deepEqual(m?.despawn, { minutes: 10, unaggroed: true })
  // In parseMobPage's place: right after the points, before the quests.
  const keys = Object.keys(m ?? {})
  assert.deepEqual(keys.slice(keys.indexOf('loc'), keys.indexOf('loc') + 4), ['loc', 'placeholders', 'respawn', 'despawn'])
})

test('the common phrasings give the linked names, piped links by their page, plurals and bullets included', () => {
  const ph = (d: string, title = 'X'): string[] => placeholdersOf(title, title, page(d))
  assert.deepEqual(ph('PH is [[A Di`zok Sergeant]]'), ['A Di`zok Sergeant'])
  assert.deepEqual(ph('Placeholders are: [[Plnorrick Spinecracker]], [[Biggle Limbokker]], [[Tlin Bowfright]] and [[Lozani]]. No need to kill any.'), [
    'Plnorrick Spinecracker',
    'Biggle Limbokker',
    'Tlin Bowfright',
    'Lozani'
  ])
  assert.deepEqual(ph('Can randomly spawn in place of [[a revenant]] or [[a wanderer]].'), ['a revenant', 'a wanderer'])
  assert.deepEqual(ph('His placeholder is [[Orc Oracle (Crushbone)|an orc oracle]] and spawns at the rearmost position.'), ['Orc Oracle (Crushbone)'])
  assert.deepEqual(ph('PH are the [[Snowfang spearguard]]s around the Icepaw Gnoll camp.'), ['Snowfang spearguard'])
  assert.deepEqual(ph('PH is [[spectral keeper]] or (rarely) [[spectral partisan]] or [[spectral champion]].'), ['spectral keeper', 'spectral partisan', 'spectral champion'])
  assert.deepEqual(ph('Spawns at night (in place of [[a courier]]) in the aqueducts.'), ['a courier'])
  assert.deepEqual(ph("Vilnius' placeholder is [[a brigand]] or [[a bandit]] on the top.", 'Vilnius the Small'), ['a brigand', 'a bandit'])
  assert.deepEqual(ph('Placeholders include:\n\n* [[Narra Tanith]]\n* [[an escaped Splitpaw gnoll]]\n\nThe placeholders are on a 20 minute timer.'), ['Narra Tanith', 'an escaped Splitpaw gnoll'])
  assert.deepEqual(placeholdersOf('Guano harvester', 'Guano harvester', page('A bat.', '| placeholder = [[sonic bat]]\n')), ['sonic bat'])
})

test('no guess: unlinked names, the other direction, another mob\'s placeholder and unsure lists give nothing', () => {
  const ph = (d: string): string[] => placeholdersOf('X', 'X', page(d))
  assert.deepEqual(ph('Placeholder is a magician. Respawn time is 19 minutes. Drops the key to [[Drelzna]].'), [])
  assert.deepEqual(ph('A placeholder for [[Brother Qwinn]].  Additional placeholders include [[a mist wolf]], [[a lion]].'), [])
  assert.deepEqual(ph('Rharzar\'s PH is "[[a drake]]", if "a drake" is up, you may want to avoid killing it.'), [])
  assert.deepEqual(ph("'''Unconfirmed placeholders:''' [[a pirate]]"), [])
  assert.deepEqual(ph('An easy way to do PH is to simply Allure the [[gyrating goo]].'), [])
  assert.deepEqual(ph('Spawns in place of [[Spectral librarian]] after you turn in [[Dull Diamond]] for the quest.'), ['Spectral librarian'])
})

test('a despawn timer counts only when the sentence is about this mob', () => {
  const d = (text: string, title = 'X'): ReturnType<typeof despawnOf> => despawnOf(title, title, page(text))
  assert.deepEqual(d("'''Will despawn after 80 minutes'''"), { minutes: 80 })
  assert.deepEqual(d('Will despawn if not engaged within 10 minutes.'), { minutes: 10, unaggroed: true })
  assert.deepEqual(d('Regis will despawn after 60 minutes if not killed.', 'Regis the Reverent'), { minutes: 60 })
  assert.equal(d('The goblins will despawn after a few minutes out of combat.'), undefined)
  assert.equal(d('They should despawn in ~10 minutes.'), undefined)
  assert.equal(d('The spawned version of Trakanon despawns after 20 minutes.'), undefined)
})

test('respawn rides only on a record that draws a spawn line', () => {
  const common = '{{Namedmobpage\n| name = a bat\n| location = 100% @ (1, 2)\n| respawn_time = 6:40\n}}'
  assert.deepEqual(spawnFacts('A bat', 'a bat', common, [{ ns: 1, ew: 2, pct: 100 }]), {})
  assert.deepEqual(spawnFacts('A bat', 'a bat', common, [{ ns: 1, ew: 2, pct: 30 }]), { respawn: '6:40' })
})

test('the spawn line: Balatin reads as the owner asked; a 100% mob with no placeholder draws nothing', () => {
  const balatin = parseMobPage('Brother Balatin', BALATIN)
  assert.ok(balatin)
  const note = mobSpawnNote(balatin)
  assert.ok(note)
  assert.equal(mobSpawnNoteText(note, (p) => (p === 'plaguebone skeleton' ? 'a plaguebone skeleton' : p)), 'Rare spawn (10%) · placeholder: a plaguebone skeleton · respawn 6:40 · despawns after 10 min unaggroed')
  assert.equal(mobSpawnNote({ loc: [{ ns: 1, ew: 2, pct: 100 }], respawn: '6:40' }), null)
  assert.equal(mobSpawnNote({ loc: [{ ns: 1, ew: 2 }] }), null)
  assert.equal(mobSpawnNote({}), null)
})

test('the spawn line: shares, a placeholder without a share, a prose respawn and long timers', () => {
  const t = (m: Parameters<typeof mobSpawnNote>[0]): string => {
    const n = mobSpawnNote(m)
    return n === null ? '' : mobSpawnNoteText(n)
  }
  assert.equal(t({ loc: [{ ns: 1, ew: 2, pct: 33 }, { ns: 3, ew: 4, pct: 33 }] }), 'Spawns 33% of the time')
  assert.equal(t({ loc: [{ ns: 1, ew: 2, pct: 5 }, { ns: 3, ew: 4, pct: 20 }] }), 'Rare spawn (5-20%)')
  assert.equal(t({ placeholders: ['a trout', 'a large piranha'] }), 'Rare spawn · placeholders: a trout, a large piranha')
  assert.equal(t({ placeholders: ['a'], respawn: 'Not sure but if the gnoll is the place holder the spawn is fast.' }), 'Rare spawn · placeholder: a')
  assert.equal(t({ placeholders: ['a'], respawn: '18 hours([[variance|+/-1]])', despawn: { minutes: 150 } }), 'Rare spawn · placeholder: a · respawn 18 hours(+/-1) · despawns after 2 h 30 min')
})

test('the spawn line finds its row by page, redirect or in-game name, and only when the name is one row', async () => {
  const { mobRowFor } = await import('../src/renderer/src/features/mobs/mobNameIndex')
  const catalog = [
    { page: 'Brother Balatin', name: 'Brother Balatin', placeholders: ['plaguebone skeleton'] },
    { page: 'A plaguebone skeleton', name: 'a plaguebone skeleton', otherNames: ['Plaguebone skeleton'] },
    { page: 'A bandit (Eastern Karana)', name: 'a bandit' },
    { page: 'A bandit (Lake Rathe)', name: 'a bandit' }
  ]
  assert.equal(mobRowFor('plaguebone skeleton', catalog)?.name, 'a plaguebone skeleton')
  assert.equal(mobRowFor('Brother Balatin', catalog)?.page, 'Brother Balatin')
  assert.equal(mobRowFor('a bandit', catalog), undefined)
  assert.equal(mobRowFor('a bandit', catalog, 'A bandit (Lake Rathe)')?.page, 'A bandit (Lake Rathe)')
})
