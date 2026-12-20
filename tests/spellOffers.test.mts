// Spell scrolls offered in chat (owner, 2026-12-16, on PR #35): the message written, the same message read back on any
// channel, which spells matter, and the seeded alert. Player names are the repo's test names.
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  chatLineOf, classLevelMatches, DEFAULT_SPELL_OFFER_PREFS, isNewOffer, offerMessages, parseSpellOffer, readSpellOfferPrefs, SPELL_OFFER_ALERT_ID,
  newSpellOfferMemory, SPELL_OFFER_ALERTS_A_PLAYER, SPELL_OFFER_BANNER, SPELL_OFFER_LINE_REGEX, SPELL_OFFER_REPEAT_MS, spellKeysOf, spellOfferCaptures, spellOfferLine, tellOffer, wantedSpells, type SpellOffer
} from '../src/shared/spellOffers.ts'
import { applyCaptures, APP_SIGNAL_CAPTURES, APP_SIGNAL_SAMPLE_CAPTURES, captureNamesIn, sampleCapturesFor } from '../src/shared/alertCaptures.ts'
import { appendQuestItemLog, EMPTY_QUEST_ITEM_LOG, parseQuestItemLog, questStatusLines, SPELL_OFFER_LOG_MAX, spellOfferLogEntry, type QuestItemLogEntry } from '../src/shared/quests/questItemLog.ts'
import { seedSpellOfferAlertOnce, withSpellOfferAlert } from '../src/main/alertSpellOfferSeed.ts'
import { spellsByAnyName } from '../src/shared/spellRenames.ts'
import type { AlertDef, AlertTrigger } from '../src/shared/types.ts'

const TORPOR = { name: 'Torpor', id: 1576 }
const MALO = { name: 'Malo', id: 1578 }

test('the message: the channel opens it, in words or in numbers, and text only has no command', () => {
  assert.deepEqual(offerMessages([TORPOR, MALO], 'guild', 'words'), ['/guild Spells available: Torpor, Malo'])
  assert.deepEqual(offerMessages([TORPOR, MALO], 'say', 'codes'), ['/say EQLCE:SpellsAvail - #1576,#1578'])
  assert.deepEqual(offerMessages([TORPOR], 'reply', 'words'), ['/reply Spells available: Torpor'])
  assert.deepEqual(offerMessages([TORPOR], 'text', 'codes'), ['EQLCE:SpellsAvail - #1576'])
  assert.deepEqual(offerMessages([], 'guild', 'words'), [])
  assert.deepEqual(offerMessages([{ name: 'No number' }], 'guild', 'codes'), [], 'a spell with no known number cannot be sent as one')
})

test('no line passes the 255 characters the game takes, and none of the spells is lost', () => {
  const many = Array.from({ length: 40 }, (_, i) => ({ name: `Test Spell Number ${String(i)}`, id: 1000 + i }))
  for (const form of ['words', 'codes'] as const) {
    const lines = offerMessages(many, 'guild', form)
    assert.ok(lines.every((l) => l.length <= 255 && l.startsWith('/guild ')), form)
    const read = lines.flatMap((l) => {
      const o = parseSpellOffer(`Genektik tells the guild, '${l.slice('/guild '.length)}'`)
      return form === 'words' ? (o?.names ?? []) : (o?.ids ?? [])
    })
    assert.deepEqual(read, many.map((s) => (form === 'words' ? s.name : s.id)), form)
  }
})

test('an offer is read on every channel, and on none of them from yourself', () => {
  const said = [
    ["Genektik tells the guild, '", 'guild'], ["Genektik tells the group, '", 'group'], ["Genektik tells the raid, '", 'raid'], ["Genektik tells you, '", 'tell'],
    ["Genektik says, '", 'say'], ["Genektik says out of character, '", 'ooc'], ["Genektik shouts, '", 'shout'], ["Genektik auctions, '", 'auction'], ["Genektik tells General:2, '", 'General']
  ]
  const regex = new RegExp(SPELL_OFFER_LINE_REGEX)
  for (const [open, channel] of said) {
    for (const text of ['EQLCE:SpellsAvail - #1576,#1578', 'Spells available: Torpor, Malo']) {
      const line = `[Wed Dec 16 15:00:00 2026] ${open}${text}'`
      assert.ok(regex.test(line), `the engine's pattern takes: ${line}`)
      const o = parseSpellOffer(line)
      assert.equal(o?.channel, channel, line)
      assert.equal(o.who, 'Genektik')
      assert.equal(o.ids.length + o.names.length, 2)
    }
  }
  assert.equal(parseSpellOffer("You say to your guild, 'Spells available: Torpor'"), null)
})

test('ordinary chat, a marker in the middle of a sentence, and an empty offer are not offers', () => {
  for (const line of [
    "Genektik tells the guild, 'anyone need Torpor?'", "Genektik tells the guild, 'he said Spells available: Torpor'", "Genektik tells the guild, 'Spells available: '",
    "Genektik tells the guild, 'EQLCE:SpellsAvail - nothing'", "A guard says, 'Spells available: Torpor'", 'Genektik hits a rat for 3 points of damage.'
  ]) assert.equal(parseSpellOffer(line), null, line)
})

test("the engine's pattern takes a line that names a scroll, and no ordinary one", () => {
  const regex = new RegExp(SPELL_OFFER_LINE_REGEX, 'i')
  for (const line of ["Genektik tells General:1, 'WTS Rain Caller +2 11k / Spell: Call of Flame 9k'", "Genektik tells the guild, 'anyone need Song: Selo`s Accelerando'"]) {
    assert.ok(regex.test(`[Wed Dec 16 15:00:00 2026] ${line}`), line)
    assert.equal(chatLineOf(`[Wed Dec 16 15:00:00 2026] ${line}`)?.who, 'Genektik')
    assert.equal(parseSpellOffer(line), null, 'it is not a message of the app')
  }
  for (const line of ["Genektik tells General:1, 'WTS Distillate of Clarity VI 500p a stack'", 'You begin casting Torpor.', 'You have looted a Spell: Torpor.', 'Genektik hits a rat for 3 points of damage.']) {
    assert.equal(regex.test(`[Wed Dec 16 15:00:00 2026] ${line}`), false, line)
  }
  assert.equal(chatLineOf("You say to your guild, 'free Spell: Torpor'"), null)
  assert.equal(chatLineOf("Kramf told you, 'That'll be 5 silver 1 copper per Spell: Cure Disease.'"), null, 'a merchant naming a price')
})

const offer = (o: Partial<SpellOffer> = {}): SpellOffer => ({
  who: 'Genektik', channel: 'guild', ts: 1_000_000,
  spells: [
    { name: 'Torpor', classes: [{ cls: 'SHM', level: 60 }] },
    { name: 'Banishment', classes: [{ cls: 'DRU', level: 60 }, { cls: 'MAG', level: 60 }] },
    { name: 'Gate', classes: [{ cls: 'MAG', level: 5 }, { cls: 'WIZ', level: 5 }] }
  ],
  ...o
})
const NONE: ReadonlySet<string> = new Set()

test('classes and levels must be met by one class of the spell', () => {
  const names = (p: Partial<typeof DEFAULT_SPELL_OFFER_PREFS>): string[] => wantedSpells(offer(), { ...DEFAULT_SPELL_OFFER_PREFS, ...p }, NONE).map((s) => s.name)
  assert.deepEqual(names({}), ['Torpor', 'Banishment', 'Gate'], 'no choice is every spell')
  assert.deepEqual(names({ classes: ['MAG', 'ENC'], minLevel: 50 }), ['Banishment'], "the owner's example: only mag and enc above 50")
  assert.deepEqual(names({ maxLevel: 10 }), ['Gate'])
  assert.equal(classLevelMatches([{ cls: 'CLR', level: 10 }, { cls: 'DRU', level: 50 }], { classes: ['CLR'], minLevel: 50 }), false)
})

test('a spell already had is left out, unless the player says otherwise', () => {
  const have = new Set(spellKeysOf('Torpor'))
  assert.deepEqual(wantedSpells(offer(), DEFAULT_SPELL_OFFER_PREFS, have).map((s) => s.name), ['Banishment', 'Gate'])
  assert.equal(wantedSpells(offer(), { ...DEFAULT_SPELL_OFFER_PREFS, missingOnly: false }, have).length, 3)
})

test('the words name the player, the spells and the classes asked about, and fill the alert', () => {
  const prefs = { ...DEFAULT_SPELL_OFFER_PREFS, classes: ['MAG' as const] }
  const c = spellOfferCaptures(offer(), wantedSpells(offer(), prefs, NONE), prefs)
  assert.equal(spellOfferLine(c), 'Genektik has Spell: Banishment (MAG 60), Spell: Gate (MAG 5) that you want (guild)')
  assert.equal(applyCaptures(SPELL_OFFER_BANNER, c), 'Genektik has Spell: Banishment (MAG 60), Spell: Gate (MAG 5) that you want')
  assert.deepEqual(Object.keys(c).sort(), [...APP_SIGNAL_CAPTURES.spellOffer].sort())
  assert.deepEqual(Object.keys(APP_SIGNAL_SAMPLE_CAPTURES.spellOffer).sort(), [...APP_SIGNAL_CAPTURES.spellOffer].sort())
  const many = Array.from({ length: 8 }, (_, i) => ({ name: `Test ${String(i)}`, classes: [] }))
  assert.match(spellOfferCaptures(offer(), many, prefs).spells, /Spell: Test 4 and 3 more$/)
})

test('the words say what it is offered for, and a bard scroll is a Song', () => {
  const spells = [
    { name: 'Call of Flame', classes: [{ cls: 'RNG' as const, level: 49 }], deal: 'sale' as const, price: 9000 },
    { name: 'Clarity II', classes: [{ cls: 'ENC' as const, level: 54 }], deal: 'sale' as const },
    { name: 'Banishment', classes: [{ cls: 'MAG' as const, level: 60 }], deal: 'free' as const },
    { name: "Selo's Accelerando", classes: [{ cls: 'BRD' as const, level: 5 }] }
  ]
  const c = spellOfferCaptures(offer({ chat: true, channel: 'General' }), spells, DEFAULT_SPELL_OFFER_PREFS)
  assert.equal(
    spellOfferLine(c),
    "Genektik has Spell: Call of Flame (RNG 49) for sale at 9k, Spell: Clarity II (ENC 54) for sale, Spell: Banishment (MAG 60) for free, Song: Selo's Accelerando (BRD 5) that you want (General)"
  )
})

test('ordinary chat can be turned off, and a message of the app still counts', () => {
  const prefs = { ...DEFAULT_SPELL_OFFER_PREFS, chat: false }
  assert.equal(DEFAULT_SPELL_OFFER_PREFS.chat, true)
  assert.deepEqual(wantedSpells(offer({ chat: true }), prefs, NONE), [])
  assert.equal(wantedSpells(offer(), prefs, NONE).length, 3)
})

test('the same offer again within ten minutes is not news; a new spell or a later repeat is', () => {
  const seen = new Map<string, number>()
  const all = offer().spells
  assert.equal(isNewOffer(seen, offer(), all.slice(0, 2)), true)
  assert.equal(isNewOffer(seen, offer({ channel: 'General', ts: 1_060_000 }), all.slice(0, 2)), false)
  assert.equal(isNewOffer(seen, offer(), all.slice(0, 1)), false, 'one of them gone from the list is not news')
  assert.equal(isNewOffer(seen, offer(), all), true, 'a spell not offered before is')
  assert.equal(isNewOffer(seen, offer({ who: 'Xarann' }), all), true, 'nor is another player the same one')
  assert.equal(isNewOffer(seen, offer({ ts: 1_060_000 + SPELL_OFFER_REPEAT_MS + 1 }), all), true)
})

test('an ad repeated every minute is one line for as long as it runs, whatever happens to its price', () => {
  const seen = new Map<string, number>()
  const ad = (minute: number, deal: 'sale' | 'free', price?: number): boolean =>
    isNewOffer(seen, offer({ ts: minute * 60_000 }), [{ name: 'Torpor', classes: [], deal, ...(price === undefined ? {} : { price }) }])
  assert.equal(ad(0, 'sale', 10_000), true)
  for (let m = 1; m <= 180; m++) assert.equal(ad(m, 'sale', m < 90 ? 10_000 : 8000), false, `minute ${String(m)}`)
  assert.equal(ad(181, 'free'), true, 'now free is news')
  assert.equal(ad(195, 'sale', 8000), true, 'and so is the ad after a quarter of an hour without it')
})

test('one player naming spell after spell stops setting off the alert; the Event log still has them, and others still alert', () => {
  const m = newSpellOfferMemory()
  const say = (who: string, n: number, ts: number): { news: boolean; alert: boolean } =>
    tellOffer(m, 'Drywrought|oggok', offer({ who, ts }), [{ name: `Spell ${String(n)}`, classes: [] }])
  const told = Array.from({ length: 50 }, (_, i) => say(i % 2 === 0 ? 'Xarann' : 'xarann', i, 1_000_000 + i * 1000))
  assert.equal(told.filter((t) => t.alert).length, SPELL_OFFER_ALERTS_A_PLAYER)
  assert.ok(told.every((t) => t.news))
  assert.deepEqual(say('Genektik', 0, 1_050_000), { news: true, alert: true })
  assert.deepEqual(say('Xarann', 99, 1_050_000 + SPELL_OFFER_REPEAT_MS), { news: true, alert: true }, 'ten minutes on they may again')
})

test("what one character was told is news to the player's next one", () => {
  const m = newSpellOfferMemory()
  const all = offer().spells
  assert.deepEqual(tellOffer(m, 'Drywrought|oggok', offer(), all), { news: true, alert: true })
  assert.deepEqual(tellOffer(m, 'Drywrought|oggok', offer(), all), { news: false, alert: false })
  assert.deepEqual(tellOffer(m, 'Valtari|neriak', offer(), all), { news: true, alert: true })
  assert.deepEqual(tellOffer(m, 'Valtari|neriak', offer(), []), { news: false, alert: false }, 'nothing wanted, nothing told')
})

test('the choice: Event log on and alert off as shipped, and a broken stored value is the default', () => {
  assert.deepEqual(readSpellOfferPrefs(null), { classes: [], missingOnly: true, log: true, chat: true })
  assert.deepEqual(readSpellOfferPrefs('not json'), DEFAULT_SPELL_OFFER_PREFS)
  assert.deepEqual(readSpellOfferPrefs('null'), DEFAULT_SPELL_OFFER_PREFS)
  assert.deepEqual(readSpellOfferPrefs(JSON.stringify({ classes: ['MAG', 'nope', 7], minLevel: 50, maxLevel: -1, missingOnly: false, log: false, chat: false })), { classes: ['MAG'], minLevel: 50, missingOnly: false, log: false, chat: false })
})

test('an offer is a line of the Event log and no line of the Quests overlay', () => {
  const entry = spellOfferLogEntry('Genektik has Spell: Torpor (SHM 60) that you want (guild)', undefined, 1000, 0)
  const log = parseQuestItemLog(JSON.stringify({ ...EMPTY_QUEST_ITEM_LOG, entries: [entry] }))
  assert.deepEqual(log.entries, [entry])
  assert.deepEqual(questStatusLines(log, 2000), [])
})

test('the alert is seeded once, off, and stays deleted', () => {
  const data: Record<string, unknown> = {}
  const store = { get: (k: string) => data[k], set: (k: string, v: unknown) => { data[k] = v } } as unknown as Parameters<typeof seedSpellOfferAlertOnce>[1]
  const copySeed = (seeds: readonly AlertDef[]): AlertDef[] => seeds.map((a) => ({ ...a }))
  const [def] = seedSpellOfferAlertOnce([], store, copySeed)
  assert.equal(def.id, SPELL_OFFER_ALERT_ID)
  assert.equal(def.enabled, false)
  assert.deepEqual(def.trigger, { type: 'app', signal: 'spellOffer' })
  assert.deepEqual(seedSpellOfferAlertOnce([], store, copySeed), [])
})

test('Reset alerts brings the alert back, as it does every other alert seeded on its own', () => {
  const copySeed = (seeds: readonly AlertDef[]): AlertDef[] => seeds.map((a) => ({ ...a }))
  const [def] = withSpellOfferAlert([], undefined, copySeed)
  assert.equal(def.id, SPELL_OFFER_ALERT_ID)
  const list = [{ ...def, enabled: true }]
  assert.equal(withSpellOfferAlert(list, undefined, copySeed), list, "the player's own copy stands")
  // store.ts opens the settings file, so the two lists are compared in its text
  const store = readFileSync(new URL('../src/main/store.ts', import.meta.url), 'utf8')
  const reset = /export function resetAlerts\(\)[^]*?\n\}/.exec(store.replace(/\r/g, ''))?.[0] ?? ''
  const seeded = new Set([...store.matchAll(/\bseed(\w+Alerts?)Once\b/g)].map((m) => m[1]))
  assert.ok(seeded.size >= 5 && seeded.has('SpellOfferAlert'), [...seeded].join(', '))
  assert.deepEqual([...seeded].filter((n) => !new RegExp(`\\bwith${n}\\b`).test(reset)), [], 'seeded on its own but lost by Reset alerts')
})

test("other players' offers never push the player's own quest item lines out of the list", () => {
  const mine: QuestItemLogEntry = { id: 'mine', ts: 1, signal: 'questItemLost', line: 'Sold: Bat Wing, now 1 of 4', quest: 'Bat Wing Soup', color: '#ff0000' }
  let log = appendQuestItemLog(EMPTY_QUEST_ITEM_LOG, mine, 'a|b')
  for (let i = 0; i < 40; i++) log = appendQuestItemLog(log, spellOfferLogEntry(`offer ${String(i)}`, undefined, 2 + i, i), 'a|b')
  assert.equal(log.entries[0].id, 'mine')
  assert.equal(log.entries.length, 1 + SPELL_OFFER_LOG_MAX)
  assert.equal(log.entries.at(-1)?.line, 'offer 39', 'the newest offers are the ones kept')
  assert.deepEqual(parseQuestItemLog(JSON.stringify(log)), log)
})

test('a spell the game renamed is found under either name', () => {
  const old = { name: 'Wind of the North', classes: '* Druid - Level 39' }
  assert.equal(spellsByAnyName([old]).get('circle of skyfire mountains'), old)
  assert.equal(spellsByAnyName([old]).get('wind of the north'), old)
  const both = { name: 'Circle of Skyfire Mountains', classes: '' }
  assert.equal(spellsByAnyName([both, old]).get('circle of skyfire mountains'), both, "a page of its own wins over another's old name")
})

test('an alert shared from a newer version, on a signal this one does not know, names no tokens and does not throw', () => {
  const trigger = { type: 'app', signal: 'someLaterSignal' } as unknown as AlertTrigger
  assert.deepEqual(captureNamesIn(trigger), [])
  assert.equal(sampleCapturesFor(trigger), undefined)
})
