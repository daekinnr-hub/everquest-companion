// The Chat tab's rows, noise filter and profanity filter (src/shared/chat.ts, src/shared/chatNoise.ts).

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { chatKey, chatKeyCounts, chatSearchText, filterChat, highlightParts, panelRows, type ChatRow } from '../src/shared/chat'
import { DEFAULT_NOISE_RULES, REPEAT_MS, compileRule, maskProfanity, readNoiseRules, ruleWorks, withoutNoise, type NoiseRule } from '../src/shared/chatNoise'

let seq = 0
const row = (c: ChatRow['c'], w: string, m: string, more: { t?: number; n?: string; to?: string } = {}): ChatRow => ({ i: ++seq, t: 0, c, w, m, ...more })

test('a numbered channel is its own chip, after the fixed channels, which are listed even at 0', () => {
  const rows = [row('channel', 'Choppa', 'hi', { t: 0, n: 'General1' }), row('channel', 'Ragan', 'yo', { t: 0, n: 'General' }), row('group', 'Malkil', 'Yo')]
  const counts = chatKeyCounts(rows)
  assert.deepEqual(
    counts.map((c) => c.key),
    ['tell', 'group', 'guild', 'raid', 'say', 'ooc', 'shout', 'auction', 'chan:General', 'chan:General1']
  )
  assert.equal(counts.find((c) => c.key === 'group')?.count, 1)
  assert.equal(counts.find((c) => c.key === 'chan:General')?.label, 'General')
  assert.equal(chatKey(rows[0]), 'chan:General1')
})

test('the filter: channels switched off, words in the speaker or the message, and one player either side of a tell', () => {
  const rows = [row('channel', 'Choppa', 'Kedge is fast', { t: 0, n: 'General' }), row('tell', 'You', 'omw', { t: 0, to: 'Kamas' }), row('guild', 'Kamas', 'port to Kedge?')]
  const texts = rows.map(chatSearchText)
  assert.deepEqual(
    filterChat(rows, texts, { hidden: [], q: 'kedge', who: '' }).map((r) => r.w),
    ['Choppa', 'Kamas']
  )
  assert.deepEqual(
    filterChat(rows, texts, {
      hidden: ['chan:General'],
      q: 'kedge',
      who: ''
    }).map((r) => r.w),
    ['Kamas']
  )
  // "Who: Kamas" keeps his lines and the tell you sent him.
  assert.deepEqual(
    filterChat(rows, texts, { hidden: [], q: '', who: 'kamas' }).map((r) => r.m),
    ['omw', 'port to Kedge?']
  )
})

test('a highlight is pieces of text, never markup', () => {
  assert.deepEqual(highlightParts('Kedge <b>kedge</b>', 'kedge'), [
    { text: 'Kedge', hit: true },
    { text: ' <b>', hit: false },
    { text: 'kedge', hit: true },
    { text: '</b>', hit: false }
  ])
  assert.deepEqual(highlightParts('abc', ''), [{ text: 'abc', hit: false }])
})

test('the default rules: repeats, trade spam and your hails go; looking-for-group stays until switched on', () => {
  const rows = [
    row('channel', 'Leric', 'WTS Cloak 6k', { t: 1, n: 'General' }),
    row('channel', 'Goodly', 'free quiver giveaway!', { t: 2, n: 'General' }),
    row('channel', 'Goodly', 'free quiver giveaway!', {
      t: 3 + REPEAT_MS - 10,
      n: 'General'
    }),
    row('channel', 'Goodly', 'free quiver giveaway!', {
      t: 4 + 3 * REPEAT_MS,
      n: 'General'
    }),
    row('say', 'You', 'Hail, Constructed Potential', { t: 5 }),
    row('channel', 'Udar', 'LFG kedge', { t: 6, n: 'General' }),
    // what is said to you is never noise
    row('tell', 'Kamas', 'wts my old sword?', { t: 7 }),
    row('guild', 'Kamas', 'Hail, guild', { t: 8 })
  ]
  const out = withoutNoise(rows, DEFAULT_NOISE_RULES)
  assert.deepEqual(
    out.rows.map((r) => r.t),
    [2, 4 + 3 * REPEAT_MS, 6, 7, 8]
  )
  assert.equal(out.hidden, 3)
  const withLfg = DEFAULT_NOISE_RULES.map((r) => (r.id === 'lfg' ? { ...r, on: true } : r))
  assert.equal(
    withoutNoise(rows, withLfg).rows.some((r) => r.w === 'Udar'),
    false
  )
})

test('words match whole words only; a broken pattern hides nothing and says so', () => {
  const words: NoiseRule = {
    id: 'x',
    label: 'x',
    kind: 'words',
    match: 'wts, port',
    on: true
  }
  const t = compileRule(words)
  assert.ok(t?.test('WTS cloak'))
  assert.ok(t?.test('need a port!'))
  assert.equal(t?.test('important stuff'), false)
  const broken: NoiseRule = {
    id: 'y',
    label: 'y',
    kind: 'regex',
    match: '/(unclosed/',
    on: true
  }
  assert.equal(compileRule(broken), null)
  assert.equal(ruleWorks(broken), false)
  assert.equal(withoutNoise([row('channel', 'A', '(unclosed', { t: 1, n: 'General' })], [broken]).hidden, 0)
})

test('profanity is masked in place, first letter kept, and ordinary words are left alone', () => {
  assert.equal(maskProfanity('what the fuck, fucking gnolls'), 'what the f***, f****** gnolls')
  assert.equal(maskProfanity('Shit happens'), 'S*** happens')
  assert.equal(maskProfanity('a cockatrice in the Pass of the Assassin'), 'a cockatrice in the Pass of the Assassin')
  assert.equal(maskProfanity('class and grass'), 'class and grass')
})

test('stored rules: the app rules are always there with the player’s switches; the player’s own are kept; junk is dropped', () => {
  const stored = [
    { id: 'trade', label: 'old label', kind: 'words', match: 'wts', on: false },
    {
      id: 'mine-1',
      label: 'Port spam',
      kind: 'words',
      match: 'port',
      on: true
    },
    { id: 7 },
    'junk'
  ]
  const rules = readNoiseRules(stored)
  assert.deepEqual(
    rules.map((r) => r.id),
    ['repeat', 'trade', 'hails', 'lfg', 'mine-1']
  )
  const trade = rules.find((r) => r.id === 'trade')
  assert.equal(trade?.on, false)
  assert.equal(trade?.match, 'wts')
  assert.equal(trade?.label, DEFAULT_NOISE_RULES[1].label)
  assert.deepEqual(
    readNoiseRules(null),
    DEFAULT_NOISE_RULES.map((r) => ({ ...r }))
  )
})

test('the docked panel: only the picked channels, oldest first, the newest few', () => {
  const rows = [row('guild', 'Kamas', 'b', { t: 20 }), row('channel', 'Choppa', 'x', { t: 15, n: 'General' }), row('tell', 'Batal', 'a', { t: 10 }), row('group', 'Malkil', 'c', { t: 30 })]
  assert.deepEqual(
    panelRows(rows, ['tell', 'guild', 'group'], 2).map((r) => r.m),
    ['b', 'c']
  )
  assert.deepEqual(
    panelRows(rows, ['tell', 'guild'], 10).map((r) => r.m),
    ['a', 'b']
  )
})
