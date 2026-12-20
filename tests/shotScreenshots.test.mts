// Screenshot to wiki on real screenshots (tests/fixtures/shots; owner ask, 2026-10-21: "use the ones
// i gave you"): the owner's Ruined Robe window and its icon alone, Black Lizard Scale, Shrubbery's Lore tab, and Malkil's
// Windstriker on his custom UI over the ground and over the sky. The text is read with the real OCR
// (tesseract.js, local). The icon checks need the game's icon sheets, which are never committed: they
// run where an EverQuest install is found (EQ_ROOT, else the default install path) and skip elsewhere.

// The icon checks are in tests/shotIcons.test.mts and the nameplates in tests/shotNameplate.test.mts (split
// on 2026-12-14 so the three run side by side); the readers all three share are in tests/shotReaders.mts.

import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { readLines, stopOcr } from '../src/main/shot/ocr.ts'
import type { ItemShot } from '../src/main/shot/readItemShot.ts'
import { keptAfter, shotKind } from '../src/shared/itemShotKeep.ts'
import type { ItemShotReply } from '../src/shared/itemWindow.ts'
import { itemPage } from '../src/shared/wikiPage.ts'
import { readSpellWindow } from '../src/shared/spellWindow.ts'
import { readPng } from './shotPng.mts'
import { font, lines, NO_GDI, read, SHOTS, textOnly } from './shotReaders.mts'

after(() => stopOcr())

test("RUINED ROBE (THE OWNER'S WINDOW): THE STATSBLOCK IS THE OWNER'S PAGE, LINE FOR LINE", async () => {
  const s = await read('ruined-robe.png', textOnly)
  assert.deepEqual(lines(s), [
    'Lore Equipped, No Trade, Temporary<br>',
    'Slot: CHEST<br>',
    'AC: 1<br>',
    'CHA: -20<br>',
    'SV MAGIC: -15  SV FIRE: -15  SV COLD: -15  SV DISEASE: -15  SV POISON: -15<br>',
    'Size: MEDIUM WT: 2.0<br>',
    'Class: NEC WIZ MAG ENC<br>',
    'Race: ALL<br>'
  ])
  assert.equal(s.read.name, 'Ruined Robe')
})

test('BLACK LIZARD SCALE: QUEST FLAG, WEIGHT, AND THE VALUE LINE (3s 8c)', async () => {
  const s = await read('black-lizard-scale.png', textOnly)
  assert.deepEqual(lines(s), ['Quest<br>', 'Size: MEDIUM WT: 2.0<br>', 'Class: NONE<br>', 'Race: NONE<br>'])
  assert.equal(s.read.valueCopper, 38)
})

test('VIAL OF SWAMP WATER (THE OWNER\'S, D1): THE FLAGS AS THE WINDOW PRINTS THEM, SIZE BEFORE WT, NONE IN CAPS', async () => {
  // The owner asked why No Trade became NO DROP (2026-10-21); the ruling: follow the wiki's recent norm.
  const s = await read('vial-of-swamp-water.png', textOnly)
  assert.deepEqual(lines(s), ['No Trade, Quest<br>', 'Size: TINY WT: 1.0<br>', 'Class: NONE<br>', 'Race: NONE<br>'])
})

test("BEACON MOUNT (THE OWNER'S, 2026-11-21): NO SLOT AND NO STATS, THE ICON READ AS A WORD BEFORE Class:, STILL A WINDOW", async () => {
  const s = await read('beacon-mount.png', textOnly)
  assert.deepEqual(lines(s), ['No Trade<br>', 'Size: MEDIUM WT: 12.0<br>', 'Class: ALL<br>', 'Race: ALL<br>'])
  assert.equal(s.read.name, 'Beacon Mount')
  assert.equal(shotKind({ read: s.read, lines: s.lines, icons: s.icons, ms: s.ms }), 'window')
})

test("SUREFALL FLETCHING KIT (MALKIL'S CONTAINER, 2026-10-21): CAPACITY, SIZE CAPACITY, AND THE DEITY PRINTED WITHOUT ITS LABEL", async () => {
  const s = await read('surefall-fletching-kit.png', textOnly)
  assert.deepEqual(lines(s), ['No Trade<br>', 'Size: SMALL WT: 0.1<br>', 'Capacity: 8 Size Capacity: GIANT<br>', 'Class: ALL<br>', 'Race: ALL<br>', 'Deity: Karana<br>'])
  assert.deepEqual(s.read.unread, [])
})

for (const file of ['windstriker-ground.png', 'windstriker-sky.png']) {
  test(`WINDSTRIKER, MALKIL'S UI (${file}): THE WEAPON AND STATS; DMG 90; NO EXALTATION'S EFFECT AS THE BOW'S OWN`, async () => {
    const s = await read(file, textOnly)
    const got = lines(s)
    for (const want of ['Slot: RANGE<br>', 'Skill: Archery  Atk Delay: 60<br>', 'DMG: 90<br>', 'Range: 300<br>', 'SV VOID: +10<br>', 'Size: MEDIUM WT: 0.4<br>', 'Class: RNG<br>', 'Race: ALL<br>']) {
      assert.ok(got.includes(want), `${want} in ${JSON.stringify(got)}`)
    }
    assert.ok(got.some((l) => l.startsWith('STR: +15  AGI: +15  DEX: +15  HP: +100')), JSON.stringify(got))
    // The Focus and Click Exaltation slots hold Idol of the Underking and Rain Caller, which grant
    // Improved Healing III and Firestrike (items.json): neither is written as the bow's own, and both are said.
    assert.ok(!got.some((l) => l.includes('Firestrike')), JSON.stringify(got))
    assert.equal(s.read.focusEffect, undefined)
    assert.ok(s.read.checks?.some((c) => c.startsWith('Focus effect Improved Healing III not written')), JSON.stringify(s.read.checks))
    assert.ok(s.read.checks?.some((c) => c.startsWith('Click effect Firestrike not written') && c.includes('Rain Caller')), JSON.stringify(s.read.checks))
  })
}

test("SHRUBBERY, THE LORE TAB (THE OWNER'S, 2026-10-21): A TWO-WORD LORE IS READ AND KEPT AS LORE", async () => {
  const s = await read('shrubbery-lore.png', textOnly)
  assert.equal(s.read.lore, 'Ordinary Plant')
  assert.equal(shotKind({ read: s.read, lines: s.lines, icons: s.icons, ms: s.ms }), 'lore')
})

test("BURST OF FLAME, THE SPELL DISPLAY WINDOW (THE OWNER'S, 2026-10-21): NAME, FIELDS AND THE FILE'S WORDS WITH THE WINDOW'S NUMBERS", async () => {
  const lines = (await readLines(readPng(join(SHOTS, 'burst-of-flame-spell.png')))).map((l) => l.text)
  const r = readSpellWindow(lines, 'Creates a ball of fire that burns your target, doing between #1 and @1 damage.')
  assert.equal(r.name, 'Burst of Flame')
  assert.equal(r.description, 'Creates a ball of fire that burns your target, doing between 4 and 5 damage.')
  for (const [k, v] of Object.entries({ duration: 'Instant', mana: '4', casting_time: '1.50', range: '200', target_type: 'Single', resist: 'Fire', skill: '[[Skill Evocation | Evocation]]' })) {
    assert.equal(r.fields[k], v, `${k} in ${JSON.stringify(lines)}`)
  }
  assert.equal(r.fields.msg_cast_on_other, 'Someone singes as the Burst of Flame hits them.')
})

test("BROKEN ARROW (THE OWNER'S, 2026-12-10): SIZE, CLASS, RACE, NO WEIGHT LINE, AND THE VALUE `absolutely nothing` IS ZERO", { skip: NO_GDI }, async () => {
  const s = await read('broken-arrow.png', { ...textOnly, ...font })
  // The window prints no Weight line, so none is written.
  assert.deepEqual(lines(s), ['Size: MEDIUM<br>', 'Class: ALL<br>', 'Race: ALL<br>'])
  assert.equal(s.read.name, 'Broken Arrow')
  assert.equal(s.read.valueCopper, 0)
})

test("WAR-HARDENED LEGPLATES +1 (THE OWNER'S, 2026-12-10): THE TIER BAR `Tier 1  0 / 2` IS READ, SO THE +0 BLOCK IS EXACT AND IS THE WIKI PAGE'S", { skip: NO_GDI }, async () => {
  // OCR read the bar's row with the Merge and Place buttons as `tern | TEE`; every merge progress of
  // tier 1 was tried and AC, STA, END and WT were left `?`. The page: AC 40, STA +25, END +100, WT 8.0.
  const s = await read('war-hardened-legplates-1.png', { ...textOnly, ...font })
  assert.equal(s.read.tier, 1)
  assert.ok(s.read.checks?.includes('Merge progress 0/2 from the Tier bar.'), JSON.stringify(s.read.checks))
  assert.deepEqual(s.read.baseStatsblock?.split('\n').filter(Boolean), [
    'Lore Equipped, No Trade<br>',
    'Slot: LEGS<br>',
    'AC: 40<br>',
    'STA: +25  END: +100  End Regen: +6<br>',
    'SV MAGIC: +10  SV FIRE: +5  SV COLD: +5<br>',
    'Size: LARGE WT: 8.0<br>',
    'Class: WAR PAL SHD<br>',
    'Race: ALL<br>'
  ])
  // The same bar on Cap of the Arcanist +1 settles its MANA: +125, as its page says (was "any of +119, +125").
  const cap = await read('cap-of-the-arcanist-1.png', { ...textOnly, ...font })
  assert.ok(cap.read.baseStatsblock?.includes('STA: +10  MANA: +125<br>'), cap.read.baseStatsblock)
  assert.ok(!cap.read.baseStatsblock.includes('?'), cap.read.baseStatsblock)
})

test("VOID FRAGMENT OF THE BEYOND (THE OWNER'S, 2026-12-10): THE THREE UPGRADE LINES AND No Storage ARE KEPT", { skip: NO_GDI }, async () => {
  // OCR alone reads `Max Tier: 1`; the game's font reads the 11, as the app reads it.
  const s = await read('void-fragment-of-the-beyond.png', { ...textOnly, ...font })
  assert.deepEqual(lines(s), [
    'No Trade, No Storage, No Destroy<br>',
    'Upgrade: +1 Tier<br>',
    'Max Upgrade: 512<br>',
    'Max Tier: 11<br>',
    'Size: TINY<br>',
    'Class: ALL<br>',
    'Race: ALL<br>'
  ])
  assert.deepEqual(s.read.unread, [])
  assert.equal(s.read.name, 'Void Fragment of the Beyond')
})

/** The owner's upgraded and invoked Burst of Flame windows (2026-10-21): each is the base spell's page. */
const BURST_SHOTS: readonly [string, string | undefined, RegExp][] = [
  // tier 0, a cast-speed invocation on: Cast 1.5 sec (0.5), Recovery 1.5 sec (2.5 sec)
  ['burst-of-flame-invocation.png', undefined, /^A modifier was active \(Cast 0\.5, Recovery 2\.5 sec\)/],
  // tier 1, no invocation: Cast 1.5 sec (1.47), Resist Fire -15
  ['burst-of-flame-i-tier1.png', 'I', /^The rank or a modifier changed values \(Cast 1\.47/],
  // tier 1 and the invocation: Cast 1.5 sec (0.49), Recovery 1.5 sec (2.4 sec)
  ['burst-of-flame-i-tier1-invocation.png', 'I', /^The rank or a modifier changed values \(Cast 0\.49, Recovery 2\.4 sec/]
]

for (const [file, rank, modifier] of BURST_SHOTS) {
  test(`BURST OF FLAME, ${file.toUpperCase()}: THE BASE SPELL'S PAGE (CAST 1.50, RESIST FIRE), THE RANK AND THE MODIFIER NOTED`, async () => {
    const lines = (await readLines(readPng(join(SHOTS, file)))).map((l) => l.text)
    const r = readSpellWindow(lines, 'Creates a ball of fire that burns your target, doing between #1 and @1 damage.', 'Burst of Flame')
    assert.equal(r.name, 'Burst of Flame')
    assert.equal(r.rank, rank, JSON.stringify(lines))
    assert.equal(r.fields.casting_time, '1.50')
    assert.equal(r.fields.resist, 'Fire')
    assert.equal(r.description, 'Creates a ball of fire that burns your target, doing between 4 and 5 damage.')
    assert.ok(r.checks.some((c) => modifier.test(c)), r.checks.join(' | '))
    assert.equal(r.checks.some((c) => c.startsWith('An upgraded rank was read')), rank !== undefined)
  })
}

test("SICKLY MAIDEN'S HAIR, THE LORE TAB (THE OWNER'S, 2026-10-21): TWO WRAPPED LINES ARE ONE LORE; THE TITLE BAR'S JUNK IS NOT THE NAME", async () => {
  const s = await read('sickly-maidens-hair-lore.png', textOnly)
  assert.equal(s.read.lore, 'This sample of long, golden grass is tinged with disease')
  assert.equal(s.read.name, "Sickly Maiden's Hair")
  assert.equal(s.read.statsblock, '')
})

test("PETAMORPH WAND: WEREWOLF, THE LORE TAB WHOLE (THE OWNER'S, 2026-10-22): A TAB ROW READ AS 'Descriplic' IS STILL THE TAB ROW; THE SCROLLBAR IS NOT LORE", async () => {
  // The owner had to shrink and crop the window before it read ("ERROR: unable to read image"): OCR read
  // the tab row `VE A Descriplic y A rr Lore | hy.`, so the lore was that line.
  const s = await read('petamorph-wand-werewolf-lore.png', textOnly)
  assert.equal(s.read.lore, 'Likes moongazing.')
  assert.equal(s.read.name, 'Petamorph Wand: Werewolf')
  assert.equal(s.read.statsblock, '')
})

test("PETAMORPH WAND: WEREWOLF, ENLARGED (THE OWNER'S, 2026-10-22): THE CLICK EFFECT IS ONE CLEAN LINE; THE LORE TAB READS WITH ITS 'Lore' LOST", async () => {
  const w = await read('petamorph-wand-werewolf.png', textOnly)
  assert.equal(w.read.name, 'Petamorph Wand: Werewolf')
  assert.equal(w.read.loreTab, true)
  assert.ok(w.read.statsblock.includes("Effect: [[Summon Familiar: Werewolf|<span class='itemeff'>Summon Familiar: Werewolf</span>]] (Clicky, Can Equip, Casting Time: 5.0, Cooldown: 10 seconds)<br>"), w.read.statsblock)
  assert.ok(w.read.statsblock.includes('No Trade, Attunable, Heirloom<br>') && w.read.statsblock.includes('Slot: AMMO<br>'), w.read.statsblock)
  // The tab row read as `Wr ~~ Descriplic TRVAC) N "ra . Coe:`: no Lore word, a slipped Description near the top.
  const l = await read('petamorph-wand-werewolf-lore-large.png', textOnly)
  assert.equal(l.read.lore, 'Likes moongazing.')
  assert.equal(l.read.name, 'Petamorph Wand: Werewolf')
})

test("EARRING OF EXPERIMENTATION (THE OWNER'S CAPTURE, 2026-10-23): A SLIPPED FLAG WORD (`Altunable`) IS THE FLAG LINE, NOT THE NAME", async () => {
  const e = await read('earring-of-experimentation.png', textOnly)
  assert.equal(e.read.name, 'Earring of Experimentation')
  assert.ok(e.read.statsblock.startsWith('\nAttunable<br>\nSlot: EAR<br>\nAC: 3<br>'), e.read.statsblock)
  assert.ok(e.read.checks?.includes('Flag read as "Altunable", taken as Attunable.'), String(e.read.checks))
  // Its Lore tab, snipped tight and wide: a number and `#` are lore, the scrollbar's arrow (`t`) is not.
  for (const f of ['earring-of-experimentation-lore.png', 'earring-of-experimentation-lore-wide.png']) {
    const l = await read(f, textOnly)
    assert.equal(l.read.lore, 'Attempt # 326', f)
  }
  // The tight snip's title edge reads `| __Eaming ...`: the frame's marks go, the slip stays for the row to match.
  assert.ok(!(await read('earring-of-experimentation-lore.png', textOnly)).read.name?.startsWith('_'))
})

test("PEERLESS SAPPHIRE'S LORE TAB (THE OWNER'S, 2026-10-23): A TAB ROW READ `D esc fp tion - ore Pp` IS STILL THE TAB ROW, TALL OR CROPPED", async () => {
  for (const f of ['peerless-sapphire-lore.png', 'peerless-sapphire-lore-cropped.png']) {
    const l = await read(f, textOnly)
    assert.equal(l.read.lore, "You can't put a price on this. Thankfully.", f)
    assert.equal(l.read.name, 'Peerless Sapphire', f)
  }
})

test("WU'S FIST OF MASTERY +10 (AUGMENTED) (THE OWNER'S, 2026-10-21): THE +10 PATH, NO EXALTATION LINE, NO EFFECT AN EXALTATION GRANTS", async () => {
  const s = await read('wus-fist-of-mastery-10-augmented.png', textOnly)
  assert.equal(s.read.name, "Wu's Fist of Mastery")
  assert.equal(s.read.tier, 10)
  const got = lines(s)
  for (const want of ['No Trade, Placeable<br>', 'Slot: PRIMARY SECONDARY<br>', 'Size: TINY WT: 0.1<br>', 'Class: MNK<br>', 'Race: ALL<br>']) assert.ok(got.includes(want), `${want} in ${JSON.stringify(got)}`)
  // The Click and Proc slots hold Golem Metal Wand and Cherista's Fangs, which grant Pillage Enchantment
  // and Lifebite (items.json; Wu's Fist's own page has no effect): neither is written as the item's.
  assert.ok(!got.some((l) => /Exaltation|Ornamentation|Effect:/.test(l)), JSON.stringify(got))
  const checks = s.read.checks ?? []
  assert.ok(checks.some((c) => c.startsWith('Click effect Pillage Enchantment not written') && c.includes('Golem Metal Wand (Exaltation)')), JSON.stringify(checks))
  assert.ok(checks.some((c) => c.startsWith('Combat effect Lifebite not written') && c.includes("Proc Exaltation slot holds Cherista's Fangs (Exaltation)")), JSON.stringify(checks))
  // The +10 numbers are the upgraded item's: taken back by the upgrade rules (DMG 32 at +10 is 16; the
  // Accuracy is the upgrade's own), and Weight, which several +0 values give, left `?` (owner, 2026-10-25).
  assert.ok(checks.some((c) => c.startsWith('This window is +10')), JSON.stringify(checks))
  assert.ok(s.read.baseStatsblock?.includes('DMG: 16<br>'), s.read.baseStatsblock)
  assert.ok(s.read.baseStatsblock.includes('Size: TINY WT: ?<br>'), s.read.baseStatsblock)
  assert.ok(!s.read.baseStatsblock.includes('Accuracy'), s.read.baseStatsblock)
})

test("PETAMORPH WAND: MUMMY (THE OWNER'S, 2026-10-23): THE WINDOW AND ITS LORE TAB GIVE THE PAGE THE WEREWOLF PAGE IS, LINE FOR LINE", async () => {
  // The owner: "how come the app doesn't have as much details for my new pet summon mummy than the old one does?"
  const w = await read('petamorph-wand-mummy.png', textOnly)
  // The Lore tab's row read as garble (`"FCT Desorgwtngy 7 WIC 2d 0d 7 PAC`): still the tab row, so the lore is the sentence.
  const l = await read('petamorph-wand-mummy-lore.png', textOnly)
  const asReply = (s: ItemShot): ItemShotReply => ({ read: s.read, lines: s.lines, icons: [], ms: 0 })
  assert.equal(shotKind(asReply(w)), 'window')
  assert.equal(shotKind(asReply(l)), 'lore')
  const kept = keptAfter(keptAfter(undefined, asReply(w), 'window'), asReply(l), 'lore')
  const page = itemPage({ name: 'Petamorph Wand: Mummy', drops: [], soldBy: [], crafted: false }, { ...kept, iconId: 1282 })
  const classes = ['Bard', 'Beastlord', 'Berserker', 'Cleric', 'Druid', 'Enchanter', 'Magician', 'Monk', 'Necromancer', 'Paladin', 'Ranger', 'Rogue', 'Shadow Knight', 'Shaman', 'Warrior', 'Wizard']
  assert.equal(
    page,
    [
      '{{Classic Era}}', // no drop zone: Classic, the editor corrects it (owner, 2026-12-08)
      '<onlyinclude>{{Itempage',
      '|itemname = Petamorph Wand: Mummy',
      '|lucy_img_ID = 1282',
      "|notes = {{Item Lore|They haven't unraveled yet!}}",
      '|statsblock = ',
      'No Trade, Attunable, Heirloom<br>',
      'Slot: AMMO<br>',
      "Effect: [[Summon Familiar: Mummy|<span class='itemeff'>Summon Familiar: Mummy</span>]] (Clicky, Can Equip, Casting Time: 5.0, Cooldown: 10 seconds)<br>",
      'Size: SMALL WT: 0.9<br>',
      'Class: ALL<br>',
      'Race: ALL<br>',
      '',
      "Pet Illusion: [[Pet Illusion: Mummy|<span class='itemeff'>Mummy</span>]]<br>",
      '}}</onlyinclude>',
      '',
      ...classes.map((c) => `[[Category:${c} Equipment]]`),
      '',
      '[[Category:Ammo]]',
      '',
      '[[Category:Pet Illusion Items]]',
      ''
    ].join('\n')
  )
})

test("THE MUMMY'S TWO SPELL WINDOWS (THE OWNER'S, 2026-10-23): NO CLASS LINE, NO FRAME JUNK IN THE DESCRIPTION; THE WEARS-OFF MESSAGE IS ITS FIELD", async () => {
  const fam = readSpellWindow((await readLines(readPng(join(SHOTS, 'spell-familiar-mummy.png')))).map((x) => x.text))
  assert.equal(fam.name, 'Familiar: Mummy')
  assert.equal(fam.description, 'Summons a Mummy')
  assert.deepEqual(
    { d: fam.fields.duration, t: fam.fields.target_type, you: fam.fields.msg_cast_on_you, other: fam.fields.msg_cast_on_other, off: fam.fields.msg_wears_off },
    { d: '6:00:00', t: 'Self', you: 'You summon forth a small mummy.', other: 'Someone summons forth a small mummy.', off: 'Your small mummy departs.' }
  )
  const pet = readSpellWindow((await readLines(readPng(join(SHOTS, 'spell-pet-illusion-mummy.png')))).map((x) => x.text))
  assert.equal(pet.name, 'Pet Illusion: Mummy')
  assert.equal(pet.description, 'Changes your pet to look like a Mummy')
  assert.deepEqual({ d: pet.fields.duration, c: pet.fields.casting_time, t: pet.fields.target_type, r: pet.fields.range }, { d: '1:00:00', c: 'Instant', t: 'Summoned Pet', r: '200' })
})

test("SIGNET RING OF LORD EVERLING (THE OWNER'S, 2026-10-24): `Focus Effect` WITH ITS COLON UNREAD IS THE FOCUS, NOT A MANA STAT", async () => {
  const s = await read('signet-ring-of-lord-everling.png', textOnly)
  assert.equal(s.read.focusEffect, 'Mana Preservation III')
  assert.ok(lines(s).includes('STR: +7  DEX: +5  INT: +7  HP: +15  MANA: +15<br>'), s.read.statsblock)
  assert.ok(!s.read.statsblock.includes('Preservation'), 'the focus is no stat')
  const asReply = (x: ItemShot): ItemShotReply => ({ read: x.read, lines: x.lines, icons: [], ms: 0 })
  const page = itemPage({ name: 'Signet Ring of Lord Everling', drops: [], soldBy: [], crafted: false }, { ...keptAfter(undefined, asReply(s), 'window'), iconId: 1148 })
  assert.ok(page.includes('|focus_effect = Mana Preservation III'), page)
  assert.ok(page.includes('[[Category:Focus Items]]'), page)
})

// The owner's windows of 2026-11-28 (the upgrade maths' regression pair, tests/itemUpgrade.test.mts).
test("TALISMAN OF KEJAAR KERRATH +10 (AUGMENTED) (THE OWNER'S, 2026-11-28): THREE REGENS AND THE UPGRADE'S SV VOID; THE +0 PAGE IS THE COMMITTED ONE", async () => {
  const s = await read('talisman-of-kejaar-kerrath-10-augmented.png', textOnly)
  assert.equal(s.read.name, 'Talisman of Kejaar Kerrath')
  assert.equal(s.read.tier, 10)
  assert.deepEqual(lines(s), [
    'Lore Equipped, No Trade<br>',
    'Slot: NECK<br>',
    'HP Regen: +12  Mana Regen: +12  End Regen: +12<br>',
    'SV VOID: +10<br>',
    'Size: TINY WT: 0.1<br>',
    'Class: ALL<br>',
    'Race: ALL<br>'
  ])
  // Taken back to +0: the regens' 2 (the page's own), the Void the upgrade's, Weight left to the player.
  assert.ok(s.read.baseStatsblock?.includes('HP Regen: +2  Mana Regen: +2  End Regen: +2<br>'), s.read.baseStatsblock)
  assert.ok(!s.read.baseStatsblock.includes('VOID'), s.read.baseStatsblock)
  // The Focus Exaltation slot holds Black Alloy Medallion: Mana Preservation II is not written as the item's.
  assert.equal(s.read.focusEffect, undefined)
  assert.ok(s.read.checks?.some((c) => c.startsWith('Focus effect Mana Preservation II not written') && c.includes('Black Alloy Medallion')), JSON.stringify(s.read.checks))
})

test("BLOODSTAR PENDANT +8 AT 43/256 (THE OWNER'S, 2026-11-28): THE TIER BAR OCR READS `lier8 43/256` STILL GIVES THE MERGE PROGRESS; THE +0 PAGE IS THE COMMITTED ONE", async () => {
  const s = await read('bloodstar-pendant-8.png', textOnly)
  assert.equal(s.read.name, 'Bloodstar Pendant')
  assert.equal(s.read.tier, 8)
  const got = lines(s)
  for (const want of ['Slot: NECK<br>', 'AC: 13<br>', 'SV MAGIC: +13  SV FIRE: +13  SV COLD: +13  SV DISEASE: +13  SV POISON: +13  SV VOID: +8<br>', 'Size: TINY WT: 0.1<br>', 'Class: WAR CLR PAL RNG SHD DRU MNK BRD ROG NEC WIZ MAG ENC<br>']) {
    assert.ok(got.includes(want), `${want} in ${JSON.stringify(got)}`)
  }
  assert.deepEqual(s.read.unread, [])
  assert.ok(s.read.checks?.includes('Merge progress 43/256 from the Tier bar.'), JSON.stringify(s.read.checks))
  const base = s.read.baseStatsblock ?? ''
  for (const want of ['AC: 5<br>', 'SV MAGIC: +5  SV FIRE: +5  SV COLD: +5  SV DISEASE: +5  SV POISON: +5<br>']) assert.ok(base.includes(want), `${want} in ${base}`)
  assert.ok(/STR: \+9 .*INT: \+9 .*CHA: \+9/.test(base) && !base.includes('VOID'), base)
})
